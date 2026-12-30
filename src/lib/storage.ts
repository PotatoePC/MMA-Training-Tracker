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
