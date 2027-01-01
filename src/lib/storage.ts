import type {
  AppData,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "./types";
import { createSeedData } from "./seed";
import { dedupeExerciseNames, syncExercisePreferences } from "./exercises";
import { normalizeUserProfile } from "./rings";

const STORAGE_KEY = "mma-training-tracker-v1";
export const STORAGE_DRAFTS_KEY = "mma-training-tracker-drafts-v1";
const STORAGE_SYNC_META_KEY = "mma-training-tracker-sync-meta-v1";

export interface LocalSyncMeta {
  dirty: boolean;
  deletedSessionIds: string[];
  deletedTemplateIds: string[];
}

export function readSyncMeta(): LocalSyncMeta {
  if (typeof window === "undefined") {
    return { dirty: false, deletedSessionIds: [], deletedTemplateIds: [] };
  }
  try {
    const raw = localStorage.getItem(STORAGE_SYNC_META_KEY);
    if (!raw) {
      return { dirty: false, deletedSessionIds: [], deletedTemplateIds: [] };
    }
    const parsed = JSON.parse(raw) as Partial<LocalSyncMeta>;
    return {
      dirty: Boolean(parsed.dirty),
      deletedSessionIds: Array.isArray(parsed.deletedSessionIds)
        ? parsed.deletedSessionIds
        : [],
      deletedTemplateIds: Array.isArray(parsed.deletedTemplateIds)
        ? parsed.deletedTemplateIds
        : [],
    };
  } catch {
    return { dirty: false, deletedSessionIds: [], deletedTemplateIds: [] };
  }
}

function writeSyncMeta(meta: LocalSyncMeta): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore quota errors
  }
}

export function markLocalDirty(opts?: {
  restoredSessionId?: string;
  restoredTemplateId?: string;
}): void {
  const meta = readSyncMeta();
  meta.dirty = true;
  if (opts?.restoredSessionId) {
    meta.deletedSessionIds = meta.deletedSessionIds.filter(
      (id) => id !== opts.restoredSessionId
    );
  }
  if (opts?.restoredTemplateId) {
    meta.deletedTemplateIds = meta.deletedTemplateIds.filter(
      (id) => id !== opts.restoredTemplateId
    );
  }
  writeSyncMeta(meta);
}

export function recordDeletedSession(id: string): void {
  const meta = readSyncMeta();
  meta.dirty = true;
  if (!meta.deletedSessionIds.includes(id)) {
    meta.deletedSessionIds.push(id);
  }
  writeSyncMeta(meta);
}

export function recordDeletedTemplate(id: string): void {
  const meta = readSyncMeta();
  meta.dirty = true;
  if (!meta.deletedTemplateIds.includes(id)) {
    meta.deletedTemplateIds.push(id);
  }
  writeSyncMeta(meta);
}

export function clearSyncMeta(): void {
  writeSyncMeta({ dirty: false, deletedSessionIds: [], deletedTemplateIds: [] });
}

/**
 * Merges cloud and local AppData non-destructively, keeping the newest copy of
 * each session/template by `updatedAt || createdAt` and honoring pending local
 * deletions.
 */
export function mergeAppData(
  localData: AppData,
  cloudData: AppData | null,
  deletedSessionIds: string[] = [],
  deletedTemplateIds: string[] = []
): { merged: AppData; needsCloudPush: boolean } {
  if (!cloudData) {
    const hasLocal =
      localData.sessions.length > 0 ||
      (localData.templates?.length ?? 0) > 0 ||
      Boolean(localData.profile?.onboardingCompleted);
    return { merged: localData, needsCloudPush: hasLocal };
  }

  const deletedSessions = new Set(deletedSessionIds);
  const deletedTemplates = new Set(deletedTemplateIds);
  let needsCloudPush =
    deletedSessionIds.length > 0 || deletedTemplateIds.length > 0;

  // 1. Merge sessions by ID
  const sessionMap = new Map<string, TrainingSession>();
  for (const s of cloudData.sessions) {
    if (s.id.startsWith("seed-") || deletedSessions.has(s.id)) continue;
    sessionMap.set(s.id, s);
  }
  for (const localS of localData.sessions) {
    if (localS.id.startsWith("seed-") || deletedSessions.has(localS.id)) continue;
    const cloudS = sessionMap.get(localS.id);
    if (!cloudS) {
      sessionMap.set(localS.id, localS);
      needsCloudPush = true;
    } else {
      const localTs = localS.updatedAt || localS.createdAt || "";
      const cloudTs = cloudS.updatedAt || cloudS.createdAt || "";
      if (localTs > cloudTs) {
        sessionMap.set(localS.id, localS);
        needsCloudPush = true;
      }
    }
  }
  const mergedSessions = Array.from(sessionMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // 2. Merge templates by ID
  const templateMap = new Map<string, WorkoutTemplate>();
  for (const t of cloudData.templates ?? []) {
    if (deletedTemplates.has(t.id)) continue;
    templateMap.set(t.id, t);
  }
  for (const localT of localData.templates ?? []) {
    if (deletedTemplates.has(localT.id)) continue;
    const cloudT = templateMap.get(localT.id);
    if (!cloudT) {
      templateMap.set(localT.id, localT);
      needsCloudPush = true;
    } else {
      const localTs = localT.updatedAt || localT.createdAt || "";
      const cloudTs = cloudT.updatedAt || cloudT.createdAt || "";
      if (localTs > cloudTs) {
        templateMap.set(localT.id, localT);
        needsCloudPush = true;
      }
    }
  }
  const mergedTemplates = Array.from(templateMap.values()).sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || "")
  );

  // 3. Merge custom exercises, isometric flags, cardio types
  const mergedCustom = dedupeExerciseNames([
    ...(cloudData.customExercises ?? []),
    ...(localData.customExercises ?? []),
  ]);
  const mergedIso = dedupeExerciseNames([
    ...(cloudData.isometricExercises ?? []),
    ...(localData.isometricExercises ?? []),
  ]);
  const mergedCardio = Array.from(
    new Set([
      ...(cloudData.customCardioTypes ?? []),
      ...(localData.customCardioTypes ?? []),
    ])
  ).sort();

  // 4. Merge profile: prefer cloud profile if onboarded, else local if onboarded
  const cloudProfile = cloudData.profile
    ? normalizeUserProfile(cloudData.profile)
    : null;
  const localProfile = localData.profile
    ? normalizeUserProfile(localData.profile)
    : null;

  let mergedProfile: UserProfile;
  if (cloudProfile?.onboardingCompleted) {
    mergedProfile = cloudProfile;
  } else if (localProfile?.onboardingCompleted) {
    mergedProfile = localProfile;
    needsCloudPush = true;
  } else {
    mergedProfile = cloudProfile ?? localProfile ?? normalizeUserProfile(undefined);
  }

  // Returning users with any sessions skip onboarding automatically
  if (mergedSessions.length > 0 && !mergedProfile.onboardingCompleted) {
    mergedProfile = { ...mergedProfile, onboardingCompleted: true };
  }

  return {
    merged: {
      sessions: mergedSessions,
      templates: mergedTemplates,
      customExercises: mergedCustom,
      customCardioTypes: mergedCardio,
      isometricExercises: mergedIso,
      profile: mergedProfile,
      version: Math.max(localData.version ?? 1, cloudData.version ?? 1),
    },
    needsCloudPush,
  };
}

function applySessionPrefs(data: AppData, session: TrainingSession): void {
  if (session.strength?.exercises) {
    const synced = syncExercisePreferences(
      data.customExercises,
      data.isometricExercises ?? [],
      session.strength.exercises
    );
    data.customExercises = synced.customExercises;
    data.isometricExercises = synced.isometricExercises;
  }
  if (session.cardio?.cardioType) {
    if (!data.customCardioTypes.includes(session.cardio.cardioType)) {
      data.customCardioTypes = [
        ...data.customCardioTypes,
        session.cardio.cardioType,
      ].sort();
    }
  }
}

export function loadData(): AppData {
  if (typeof window === "undefined") {
    return createSeedData();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as AppData;
    if (!parsed.sessions || !Array.isArray(parsed.sessions)) {
      const seed = createSeedData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }

    // Filter out any legacy placeholder/seed sessions
    const cleanSessions = parsed.sessions.filter(
      (s) => !s.id.startsWith("seed-")
    );
    const rawCustom = parsed.customExercises ?? [];
    const rawIso = parsed.isometricExercises ?? [];
    const cleanCustom = dedupeExerciseNames(rawCustom);
    const cleanIso = dedupeExerciseNames(rawIso);

    const cleanData: AppData = {
      sessions: cleanSessions,
      customExercises: cleanCustom,
      customCardioTypes: parsed.customCardioTypes ?? [],
      isometricExercises: cleanIso,
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      profile: normalizeUserProfile(parsed.profile),
      version: parsed.version ?? 1,
    };

    // Persist if seed sessions or case-duplicate exercise names were cleaned
    if (
      cleanSessions.length !== parsed.sessions.length ||
      cleanCustom.length !== rawCustom.length ||
      cleanIso.length !== rawIso.length
    ) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanData));
    }

    return cleanData;
  } catch {
    const seed = createSeedData();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }
}

export function saveData(data: AppData): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function addSession(session: TrainingSession): AppData {
  const data = loadData();
  data.sessions = [...data.sessions, session].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  applySessionPrefs(data, session);
  saveData(data);
  return data;
}

export function updateSession(session: TrainingSession): AppData {
  const data = loadData();
  data.sessions = data.sessions.map((s) =>
    s.id === session.id ? session : s
  );
  if (session.strength) {
    const synced = syncExercisePreferences(
      data.customExercises,
      data.isometricExercises ?? [],
      session.strength.exercises
    );
    data.customExercises = synced.customExercises;
    data.isometricExercises = synced.isometricExercises;
  }
  saveData(data);
  return data;
}

/**
 * Idempotent session upsert: replaces an existing session with the same `id`,
 * or appends otherwise. Always keeps sessions sorted by date and syncs prefs.
 */
export function upsertSession(session: TrainingSession): AppData {
  const data = loadData();
  const idx = data.sessions.findIndex((s) => s.id === session.id);
  const nextSessions =
    idx >= 0
      ? data.sessions.map((s) => (s.id === session.id ? session : s))
      : [...data.sessions, session];
  data.sessions = nextSessions.sort((a, b) => a.date.localeCompare(b.date));
  applySessionPrefs(data, session);
  saveData(data);
  return data;
}

export function deleteSession(id: string): AppData {
  const data = loadData();
  data.sessions = data.sessions.filter((s) => s.id !== id);
  saveData(data);
  return data;
}

export function saveTemplate(template: WorkoutTemplate): AppData {
  const data = loadData();
  const existing = data.templates ?? [];
  const idx = existing.findIndex((t) => t.id === template.id);
  const next =
    idx >= 0
      ? existing.map((t) => (t.id === template.id ? template : t))
      : [...existing, template];
  data.templates = next.sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || "")
  );
  saveData(data);
  return data;
}

export function deleteTemplate(id: string): AppData {
  const data = loadData();
  data.templates = (data.templates ?? []).filter((t) => t.id !== id);
  saveData(data);
  return data;
}

export function markTemplateUsed(id: string): AppData {
  const data = loadData();
  const now = new Date().toISOString();
  data.templates = (data.templates ?? []).map((t) =>
    t.id === id ? { ...t, lastUsedAt: now } : t
  );
  saveData(data);
  return data;
}

export function saveProfile(profile: UserProfile): AppData {
  const data = loadData();
  data.profile = normalizeUserProfile(profile);
  saveData(data);
  return data;
}

/**
 * Bulk-imports sessions, deduplicating by `cardio.stravaActivityId` when
 * present, or by `id`.
 */
export function importSessions(sessions: TrainingSession[]): AppData {
  const data = loadData();
  const existingIds = new Set(data.sessions.map((s) => s.id));
  const existingStravaIds = new Set<number>();
  for (const s of data.sessions) {
    if (s.cardio?.stravaActivityId !== undefined) {
      existingStravaIds.add(s.cardio.stravaActivityId);
    }
  }

  const toAdd: TrainingSession[] = [];
  for (const session of sessions) {
    const stravaId = session.cardio?.stravaActivityId;
    if (stravaId !== undefined) {
      if (existingStravaIds.has(stravaId)) continue;
      existingStravaIds.add(stravaId);
    }
    if (existingIds.has(session.id)) continue;
    existingIds.add(session.id);
    toAdd.push(session);
    applySessionPrefs(data, session);
  }

  if (toAdd.length > 0) {
    data.sessions = [...data.sessions, ...toAdd].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    saveData(data);
  }

  return data;
}

export function resetToSeed(): AppData {
  const seed = createSeedData();
  saveData(seed);
  return seed;
}

export function getSessionsForDate(
  sessions: TrainingSession[],
  date: string
): TrainingSession[] {
  return sessions.filter((s) => s.date === date);
}

export function getSessionTypesForDate(
  sessions: TrainingSession[],
  date: string
): Set<string> {
  return new Set(sessions.filter((s) => s.date === date).map((s) => s.type));
}

function readDraftsMap(): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function saveDraft<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    const drafts = readDraftsMap();
    drafts[key] = value;
    localStorage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // ignore storage quota errors
  }
}

export function loadDraft<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  const drafts = readDraftsMap();
  if (!(key in drafts)) return null;
  return (drafts[key] as T) ?? null;
}

export function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const drafts = readDraftsMap();
    if (!(key in drafts)) return;
    delete drafts[key];
    localStorage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // ignore storage errors
  }
}
