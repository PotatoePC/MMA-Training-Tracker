import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc,
  onSnapshot,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  AppData,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "./types";
import { createSeedData } from "./seed";
import { DEFAULT_CARDIO_TYPES, DEFAULT_EXERCISES } from "./types";
import { dedupeExerciseNames, syncExercisePreferences } from "./exercises";
import { DEFAULT_USER_PROFILE, normalizeUserProfile } from "./rings";

interface PreferencesDoc {
  customExercises?: string[];
  customCardioTypes?: string[];
  isometricExercises?: string[];
  profile?: UserProfile;
  version?: number;
}

/**
 * Recursively removes `undefined` fields from plain objects and arrays so
 * Firestore writes never throw on unsupported `undefined` values.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      cleaned[k] = stripUndefined(v);
    }
    return cleaned as T;
  }
  return value;
}

/**
 * Subscribes to real-time updates for a user's sessions, templates, and preferences.
 */
export function subscribeToUserData(
  userId: string,
  onData: (data: AppData) => void,
  onError?: (err: Error) => void,
  fallbackProfile?: UserProfile
): Unsubscribe {
  if (!db) {
    onData(createSeedData());
    return () => {};
  }

  const sessionsRef = collection(db, "users", userId, "sessions");
  const templatesRef = collection(db, "users", userId, "templates");
  const prefsRef = doc(db, "users", userId, "meta", "preferences");

  let currentSessions: TrainingSession[] = [];
  let currentTemplates: WorkoutTemplate[] = [];
  let customExercises: string[] = [...DEFAULT_EXERCISES];
  let customCardioTypes: string[] = [...DEFAULT_CARDIO_TYPES];
  let isometricExercises: string[] = [];
  let currentProfile: UserProfile = normalizeUserProfile(
    fallbackProfile ?? DEFAULT_USER_PROFILE
  );

  const updateCombined = () => {
    const effectiveProfile: UserProfile =
      currentSessions.length > 0 && !currentProfile.onboardingCompleted
        ? { ...currentProfile, onboardingCompleted: true }
        : currentProfile;

    onData({
      sessions: [...currentSessions].sort((a, b) => a.date.localeCompare(b.date)),
      templates: [...currentTemplates].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || "")
      ),
      customExercises,
      customCardioTypes,
      isometricExercises,
      profile: effectiveProfile,
      version: 1,
    });
  };

  // 1. Subscribe to sessions subcollection
  const unsubSessions = onSnapshot(
    sessionsRef,
    (snapshot) => {
      // Filter out any legacy seed sessions
      currentSessions = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data() as TrainingSession;
          return { ...d, id: docSnap.id };
        })
        .filter((s) => !s.id.startsWith("seed-"));

      // Clean up any lingering seed documents in cloud storage
      const seedDocs = snapshot.docs.filter((d) => d.id.startsWith("seed-"));
      if (seedDocs.length > 0 && db) {
        const batch = writeBatch(db);
        for (const docSnap of seedDocs) {
          batch.delete(docSnap.ref);
        }
        batch.commit().catch(console.error);
      }

      updateCombined();
    },
    (err) => {
      console.error("Firestore sessions subscription error:", err);
      onError?.(err);
    }
  );

  // 2. Subscribe to templates subcollection
  const unsubTemplates = onSnapshot(
    templatesRef,
    (snapshot) => {
      currentTemplates = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as WorkoutTemplate;
        return { ...d, id: docSnap.id };
      });
      updateCombined();
    },
    (err) => {
      console.error("Firestore templates subscription error:", err);
      onError?.(err);
    }
  );

  // 3. Subscribe to preferences document
  const unsubPrefs = onSnapshot(
    prefsRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as PreferencesDoc;
        if (data.customExercises) customExercises = dedupeExerciseNames(data.customExercises);
        if (data.customCardioTypes) customCardioTypes = data.customCardioTypes;
        if (data.isometricExercises) isometricExercises = dedupeExerciseNames(data.isometricExercises);
        if (data.profile) currentProfile = normalizeUserProfile(data.profile);
      }
      updateCombined();
    },
    (err) => {
      console.error("Firestore preferences subscription error:", err);
      onError?.(err);
    }
  );

  return () => {
    unsubSessions();
    unsubTemplates();
    unsubPrefs();
  };
}

/**
 * Idempotently saves or replaces a session in Cloud Firestore.
 * Uses `setDoc` without `{ merge: true }` so removed sets/exercises delete cleanly.
 */
export async function saveSessionCloud(
  userId: string,
  session: TrainingSession
): Promise<void> {
  if (!db) return;

  const sessionDocRef = doc(db, "users", userId, "sessions", session.id);
  await setDoc(sessionDocRef, stripUndefined(session));

  // Update custom exercises/cardio only if new ones exist
  const prefsRef = doc(db, "users", userId, "meta", "preferences");
  const prefsSnap = await getDoc(prefsRef);
  const currentPrefs: PreferencesDoc = prefsSnap.exists()
    ? (prefsSnap.data() as PreferencesDoc)
    : {
        customExercises: [...DEFAULT_EXERCISES],
        customCardioTypes: [...DEFAULT_CARDIO_TYPES],
        isometricExercises: [],
      };

  let updated = false;
  let nextEx = currentPrefs.customExercises
    ? [...currentPrefs.customExercises]
    : [...DEFAULT_EXERCISES];
  const nextCar = currentPrefs.customCardioTypes
    ? [...currentPrefs.customCardioTypes]
    : [...DEFAULT_CARDIO_TYPES];
  let nextIso = currentPrefs.isometricExercises
    ? [...currentPrefs.isometricExercises]
    : [];

  if (session.strength?.exercises) {
    const synced = syncExercisePreferences(
      nextEx,
      nextIso,
      session.strength.exercises
    );
    if (synced.changed) {
      nextEx = synced.customExercises;
      nextIso = synced.isometricExercises;
      updated = true;
    }
  }

  if (session.cardio?.cardioType) {
    if (!nextCar.includes(session.cardio.cardioType)) {
      nextCar.push(session.cardio.cardioType);
      updated = true;
    }
  }

  if (updated) {
    await setDoc(
      prefsRef,
      stripUndefined({
        customExercises: nextEx,
        customCardioTypes: nextCar.sort(),
        isometricExercises: nextIso,
        version: 1,
      }),
      { merge: true }
    );
  }
}

/**
 * Deletes a session from Cloud Firestore.
 */
export async function deleteSessionCloud(
  userId: string,
  sessionId: string
): Promise<void> {
  if (!db) return;
  const sessionDocRef = doc(db, "users", userId, "sessions", sessionId);
  await deleteDoc(sessionDocRef);
}

/**
 * Saves or replaces a workout template in Cloud Firestore.
 */
export async function saveTemplateCloud(
  userId: string,
  template: WorkoutTemplate
): Promise<void> {
  if (!db) return;
  const templateDocRef = doc(db, "users", userId, "templates", template.id);
  await setDoc(templateDocRef, stripUndefined(template));
}

/**
 * Deletes a workout template from Cloud Firestore.
 */
export async function deleteTemplateCloud(
  userId: string,
  templateId: string
): Promise<void> {
  if (!db) return;
  const templateDocRef = doc(db, "users", userId, "templates", templateId);
  await deleteDoc(templateDocRef);
}

/**
 * Persists the user's Round profile & ring configuration in Cloud Firestore.
 */
export async function saveProfileCloud(
  userId: string,
  profile: UserProfile
): Promise<void> {
  if (!db) return;
  const prefsRef = doc(db, "users", userId, "meta", "preferences");
  await setDoc(
    prefsRef,
    stripUndefined({
      profile: normalizeUserProfile(profile),
      version: 1,
    }),
    { merge: true }
  );
}

/**
 * Bulk-imports sessions into Cloud Firestore, deduplicating by
 * `cardio.stravaActivityId` when present, or by `id`.
 */
export async function importSessionsCloud(
  userId: string,
  sessions: TrainingSession[]
): Promise<{ importedCount: number; skippedCount: number }> {
  if (!db || sessions.length === 0) {
    return { importedCount: 0, skippedCount: 0 };
  }

  const sessionsRef = collection(db, "users", userId, "sessions");
  const existingSnap = await getDocs(sessionsRef);

  const existingIds = new Set<string>();
  const existingStravaIds = new Set<number>();

  for (const snap of existingSnap.docs) {
    existingIds.add(snap.id);
    const data = snap.data() as TrainingSession;
    if (data.cardio?.stravaActivityId !== undefined) {
      existingStravaIds.add(data.cardio.stravaActivityId);
    }
  }

  const toImport: TrainingSession[] = [];
  let skippedCount = 0;

  for (const session of sessions) {
    const stravaId = session.cardio?.stravaActivityId;
    if (stravaId !== undefined) {
      if (existingStravaIds.has(stravaId)) {
        skippedCount += 1;
        continue;
      }
      existingStravaIds.add(stravaId);
    }
    if (existingIds.has(session.id)) {
      skippedCount += 1;
      continue;
    }
    existingIds.add(session.id);
    toImport.push(session);
  }

  if (toImport.length === 0) {
    return { importedCount: 0, skippedCount };
  }

  // Commit in chunks safely below Firestore's 500-op batch limit
  const CHUNK_SIZE = 450;
  for (let i = 0; i < toImport.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = toImport.slice(i, i + CHUNK_SIZE);
    for (const session of slice) {
      const docRef = doc(db, "users", userId, "sessions", session.id);
      batch.set(docRef, stripUndefined(session));
    }
    await batch.commit();
  }

  // Update custom exercises / cardio types if any new ones were imported
  const prefsRef = doc(db, "users", userId, "meta", "preferences");
  const prefsSnap = await getDoc(prefsRef);
  const currentPrefs: PreferencesDoc = prefsSnap.exists()
    ? (prefsSnap.data() as PreferencesDoc)
    : {
        customExercises: [...DEFAULT_EXERCISES],
        customCardioTypes: [...DEFAULT_CARDIO_TYPES],
        isometricExercises: [],
      };

  let nextEx = currentPrefs.customExercises
    ? [...currentPrefs.customExercises]
    : [...DEFAULT_EXERCISES];
  const nextCar = currentPrefs.customCardioTypes
    ? [...currentPrefs.customCardioTypes]
    : [...DEFAULT_CARDIO_TYPES];
  let nextIso = currentPrefs.isometricExercises
    ? [...currentPrefs.isometricExercises]
    : [];
  let updated = false;

  for (const session of toImport) {
    if (session.strength?.exercises) {
      const synced = syncExercisePreferences(
        nextEx,
        nextIso,
        session.strength.exercises
      );
      if (synced.changed) {
        nextEx = synced.customExercises;
        nextIso = synced.isometricExercises;
        updated = true;
      }
    }
    if (session.cardio?.cardioType && !nextCar.includes(session.cardio.cardioType)) {
      nextCar.push(session.cardio.cardioType);
      updated = true;
    }
  }

  if (updated) {
    await setDoc(
      prefsRef,
      stripUndefined({
        customExercises: nextEx,
        customCardioTypes: nextCar.sort(),
        isometricExercises: nextIso,
        version: 1,
      }),
      { merge: true }
    );
  }

  return { importedCount: toImport.length, skippedCount };
}

/**
 * Resets user cloud data (clears all cloud sessions and templates).
 */
export async function resetUserCloudData(userId: string): Promise<void> {
  if (!db) return;

  const sessionsRef = collection(db, "users", userId, "sessions");
  const templatesRef = collection(db, "users", userId, "templates");
  const [existingSessions, existingTemplates] = await Promise.all([
    getDocs(sessionsRef),
    getDocs(templatesRef),
  ]);

  const batch = writeBatch(db);
  for (const snap of existingSessions.docs) {
    batch.delete(snap.ref);
  }
  for (const snap of existingTemplates.docs) {
    batch.delete(snap.ref);
  }

  const seed = createSeedData();
  for (const s of seed.sessions) {
    const docRef = doc(db, "users", userId, "sessions", s.id);
    batch.set(docRef, stripUndefined(s));
  }

  const prefsRef = doc(db, "users", userId, "meta", "preferences");
  batch.set(
    prefsRef,
    stripUndefined({
      customExercises: seed.customExercises,
      customCardioTypes: seed.customCardioTypes,
      isometricExercises: seed.isometricExercises ?? [],
      profile: seed.profile ?? normalizeUserProfile(DEFAULT_USER_PROFILE),
      version: 1,
    })
  );

  await batch.commit();
}

/**
 * Migrates local data into the user's Firestore cloud storage.
 * If the user has never synced before, uploads existing local data or seeds it.
 */
export async function migrateLocalDataToCloud(
  userId: string,
  localData: AppData
): Promise<{ migrated: boolean; sessionCount: number }> {
  if (!db) return { migrated: false, sessionCount: 0 };

  const sessionsRef = collection(db, "users", userId, "sessions");
  const templatesRef = collection(db, "users", userId, "templates");
  const [existingSnap, existingTemplatesSnap] = await Promise.all([
    getDocs(sessionsRef),
    getDocs(templatesRef),
  ]);

  const templatesToUpload = localData.templates ?? [];

  // If cloud already has sessions, do not overwrite sessions automatically
  if (!existingSnap.empty) {
    if (existingTemplatesSnap.empty && templatesToUpload.length > 0) {
      const tplBatch = writeBatch(db);
      for (const template of templatesToUpload) {
        const docRef = doc(db, "users", userId, "templates", template.id);
        tplBatch.set(docRef, stripUndefined(template));
      }
      await tplBatch.commit();
    }
    if (localData.profile) {
      const prefsRef = doc(db, "users", userId, "meta", "preferences");
      const prefsSnap = await getDoc(prefsRef);
      const existingProfile = prefsSnap.exists()
        ? (prefsSnap.data() as PreferencesDoc).profile
        : undefined;
      if (!existingProfile) {
        await setDoc(
          prefsRef,
          stripUndefined({
            profile: normalizeUserProfile(localData.profile),
            version: localData.version ?? 1,
          }),
          { merge: true }
        );
      }
    }
    return { migrated: false, sessionCount: existingSnap.size };
  }

  const sessionsToUpload = (localData.sessions || []).filter(
    (s) => !s.id.startsWith("seed-")
  );

  const batch = writeBatch(db);

  for (const session of sessionsToUpload) {
    const docRef = doc(db, "users", userId, "sessions", session.id);
    batch.set(docRef, stripUndefined(session));
  }

  if (existingTemplatesSnap.empty && templatesToUpload.length > 0) {
    for (const template of templatesToUpload) {
      const docRef = doc(db, "users", userId, "templates", template.id);
      batch.set(docRef, stripUndefined(template));
    }
  }

  const prefsRef = doc(db, "users", userId, "meta", "preferences");
  batch.set(
    prefsRef,
    stripUndefined({
      customExercises: localData.customExercises?.length
        ? dedupeExerciseNames(localData.customExercises)
        : [...DEFAULT_EXERCISES],
      customCardioTypes: localData.customCardioTypes?.length
        ? localData.customCardioTypes
        : [...DEFAULT_CARDIO_TYPES],
      isometricExercises: dedupeExerciseNames(localData.isometricExercises || []),
      profile: normalizeUserProfile(localData.profile),
      version: localData.version ?? 1,
      migratedAt: new Date().toISOString(),
    }),
    { merge: true }
  );

  await batch.commit();
  return { migrated: true, sessionCount: sessionsToUpload.length };
}

/**
 * One-shot fetch of all user data from Firestore (used on login/app open).
 * Does not attach continuous `onSnapshot` listeners.
 */
export async function fetchCloudDataOnce(
  userId: string
): Promise<AppData | null> {
  if (!db) return null;

  const sessionsRef = collection(db, "users", userId, "sessions");
  const templatesRef = collection(db, "users", userId, "templates");
  const prefsRef = doc(db, "users", userId, "meta", "preferences");

  const [sessionsSnap, templatesSnap, prefsSnap] = await Promise.all([
    getDocs(sessionsRef),
    getDocs(templatesRef),
    getDoc(prefsRef),
  ]);

  const hasAnyCloudData =
    !sessionsSnap.empty || !templatesSnap.empty || prefsSnap.exists();
  if (!hasAnyCloudData) {
    return null;
  }

  const sessions: TrainingSession[] = sessionsSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() as TrainingSession;
      return { ...d, id: docSnap.id };
    })
    .filter((s) => !s.id.startsWith("seed-"))
    .sort((a, b) => a.date.localeCompare(b.date));

  const templates: WorkoutTemplate[] = templatesSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() as WorkoutTemplate;
      return { ...d, id: docSnap.id };
    })
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  const prefs = prefsSnap.exists()
    ? (prefsSnap.data() as PreferencesDoc)
    : undefined;

  const profile = normalizeUserProfile(prefs?.profile ?? DEFAULT_USER_PROFILE);
  const effectiveProfile: UserProfile =
    sessions.length > 0 && !profile.onboardingCompleted
      ? { ...profile, onboardingCompleted: true }
      : profile;

  return {
    sessions,
    templates,
    customExercises: prefs?.customExercises?.length
      ? dedupeExerciseNames(prefs.customExercises)
      : [...DEFAULT_EXERCISES],
    customCardioTypes: prefs?.customCardioTypes?.length
      ? prefs.customCardioTypes
      : [...DEFAULT_CARDIO_TYPES],
    isometricExercises: dedupeExerciseNames(prefs?.isometricExercises ?? []),
    profile: effectiveProfile,
    version: prefs?.version ?? 1,
  };
}

/**
 * Pushes the full local snapshot (plus any queued deletions) to Firestore in
 * chunked batches (<= 450 ops per batch).
 */
export async function pushLocalDataToCloud(
  userId: string,
  localData: AppData,
  deletedSessionIds: string[] = [],
  deletedTemplateIds: string[] = []
): Promise<void> {
  if (!db) return;

  type BatchOp =
    | {
        kind: "set";
        ref: ReturnType<typeof doc>;
        payload: Record<string, unknown>;
        merge?: boolean;
      }
    | { kind: "delete"; ref: ReturnType<typeof doc> };

  const ops: BatchOp[] = [];

  for (const id of deletedSessionIds) {
    ops.push({
      kind: "delete",
      ref: doc(db, "users", userId, "sessions", id),
    });
  }

  for (const id of deletedTemplateIds) {
    ops.push({
      kind: "delete",
      ref: doc(db, "users", userId, "templates", id),
    });
  }

  for (const session of localData.sessions) {
    if (session.id.startsWith("seed-")) continue;
    ops.push({
      kind: "set",
      ref: doc(db, "users", userId, "sessions", session.id),
      payload: stripUndefined(session) as unknown as Record<string, unknown>,
    });
  }

  for (const template of localData.templates ?? []) {
    ops.push({
      kind: "set",
      ref: doc(db, "users", userId, "templates", template.id),
      payload: stripUndefined(template) as unknown as Record<string, unknown>,
    });
  }

  ops.push({
    kind: "set",
    ref: doc(db, "users", userId, "meta", "preferences"),
    payload: stripUndefined({
      customExercises: dedupeExerciseNames(
        localData.customExercises?.length
          ? localData.customExercises
          : [...DEFAULT_EXERCISES]
      ),
      customCardioTypes: localData.customCardioTypes?.length
        ? localData.customCardioTypes
        : [...DEFAULT_CARDIO_TYPES],
      isometricExercises: dedupeExerciseNames(localData.isometricExercises ?? []),
      profile: normalizeUserProfile(localData.profile),
      version: localData.version ?? 1,
      syncedAt: new Date().toISOString(),
    }),
    merge: true,
  });

  const BATCH_LIMIT = 450;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.kind === "delete") {
        batch.delete(op.ref);
      } else if (op.merge) {
        batch.set(op.ref, op.payload, { merge: true });
      } else {
        batch.set(op.ref, op.payload);
      }
    }
    await batch.commit();
  }
}
