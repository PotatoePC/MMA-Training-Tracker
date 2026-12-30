"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AppData,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "@/lib/types";
import { syncExercisePreferences } from "@/lib/exercises";
import { DEFAULT_USER_PROFILE, normalizeUserProfile } from "@/lib/rings";
import {
  loadData,
  addSession as storageAdd,
  updateSession as storageUpdate,
  upsertSession as storageUpsert,
  deleteSession as storageDelete,
  saveTemplate as storageSaveTemplate,
  deleteTemplate as storageDeleteTemplate,
  markTemplateUsed as storageMarkTemplateUsed,
  saveProfile as storageSaveProfile,
  importSessions as storageImportSessions,
  resetToSeed,
} from "@/lib/storage";
import {
  subscribeToUserData,
  saveSessionCloud,
  deleteSessionCloud,
  saveTemplateCloud,
  deleteTemplateCloud,
  saveProfileCloud,
  importSessionsCloud,
  resetUserCloudData,
  migrateLocalDataToCloud,
} from "@/lib/firestore";
import { useAuth } from "@/context/AuthContext";

const CLOUD_DEBOUNCE_MS = 500;

function applySessionToState(prev: AppData | null, session: TrainingSession): AppData | null {
  if (!prev) return null;

  const exists = prev.sessions.some((s) => s.id === session.id);
  const nextSessions = (
    exists
      ? prev.sessions.map((s) => (s.id === session.id ? session : s))
      : [...prev.sessions, session]
  ).sort((a, b) => a.date.localeCompare(b.date));

  let customExercises = prev.customExercises;
  let isometricExercises = prev.isometricExercises ?? [];
  let customCardioTypes = prev.customCardioTypes;

  if (session.strength?.exercises) {
    const synced = syncExercisePreferences(
      customExercises,
      isometricExercises,
      session.strength.exercises
    );
    customExercises = synced.customExercises;
    isometricExercises = synced.isometricExercises;
  }

  if (
    session.cardio?.cardioType &&
    !customCardioTypes.includes(session.cardio.cardioType)
  ) {
    customCardioTypes = [...customCardioTypes, session.cardio.cardioType].sort();
  }

  return {
    ...prev,
    sessions: nextSessions,
    customExercises,
    isometricExercises,
    customCardioTypes,
  };
}

function mergePendingIntoCloudData(
  cloudData: AppData,
  pending: Map<string, TrainingSession>
): AppData {
  if (pending.size === 0) return cloudData;
  let merged: AppData | null = cloudData;
  for (const session of pending.values()) {
    merged = applySessionToState(merged, session);
  }
  return merged ?? cloudData;
}

export function useSessions() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<AppData | null>(null);
  const [ready, setReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"synced" | "syncing" | "guest">("guest");

  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const pendingSessionsRef = useRef<Map<string, TrainingSession>>(new Map());
  const inFlightWritesRef = useRef(0);
  const mountedRef = useRef(true);
  const userRef = useRef(user);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const isIdle = useCallback(() => {
    return pendingSessionsRef.current.size === 0 && inFlightWritesRef.current === 0;
  }, []);

  const runCloudWrite = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      inFlightWritesRef.current += 1;
      if (mountedRef.current) {
        setSyncStatus("syncing");
      }
      try {
        return await fn();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        if (mountedRef.current && isIdle()) {
          setSyncStatus("synced");
        }
      }
    },
    [isIdle]
  );

  const flushPendingWrites = useCallback(
    (overrideUserId?: string) => {
      const timers = pendingTimersRef.current;
      const pending = pendingSessionsRef.current;
      if (pending.size === 0 && timers.size === 0) return;

      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();

      const entries = Array.from(pending.values());
      pending.clear();

      const targetUid = overrideUserId ?? userRef.current?.uid;
      if (!targetUid || entries.length === 0) return;

      inFlightWritesRef.current += entries.length;
      Promise.allSettled(
        entries.map((session) => saveSessionCloud(targetUid, session))
      ).finally(() => {
        inFlightWritesRef.current = Math.max(
          0,
          inFlightWritesRef.current - entries.length
        );
        if (mountedRef.current && isIdle()) {
          setSyncStatus("synced");
        }
      });
    },
    [isIdle]
  );

  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushPendingWrites();
      }
    };
    const handleBeforeUnload = () => {
      flushPendingWrites();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      flushPendingWrites();
    };
  }, [flushPendingWrites]);

  useEffect(() => {
    if (authLoading) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const activeUid = user?.uid;

    if (user) {
      // Hydrate immediately from localStorage so login/reload NEVER blocks on cloud latency
      const localData = loadData();
      queueMicrotask(() => {
        if (cancelled) return;
        setData((prev) => prev ?? localData);
        setReady(true);
        setSyncStatus("syncing");
      });

      const migrationWithTimeout = Promise.race([
        migrateLocalDataToCloud(user.uid, localData),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
      ]);

      migrationWithTimeout
        .catch((err) => console.error("Initial migration error:", err))
        .finally(() => {
          if (cancelled) return;
          unsubscribe = subscribeToUserData(
            user.uid,
            (cloudData) => {
              if (cancelled) return;
              setData(mergePendingIntoCloudData(cloudData, pendingSessionsRef.current));
              setReady(true);
              if (isIdle()) {
                setSyncStatus("synced");
              }
            },
            (err) => {
              if (cancelled) return;
              console.error("Cloud subscription error:", err);
              // Keep working cleanly with local data
              setData((prev) => prev ?? loadData());
              setReady(true);
              setSyncStatus("guest");
            },
            localData.profile
          );
        });
    } else {
      // Unauthenticated / Guest mode -> LocalStorage
      queueMicrotask(() => {
        if (cancelled) return;
        setData(loadData());
        setReady(true);
        setSyncStatus("guest");
      });
    }

    return () => {
      cancelled = true;
      if (activeUid) {
        flushPendingWrites(activeUid);
      }
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [user, authLoading, flushPendingWrites, isIdle]);

  const refresh = useCallback(() => {
    if (!user) {
      setData(loadData());
    }
  }, [user]);

  const upsertSession = useCallback(
    async (
      session: TrainingSession,
      options?: { debounceCloud?: boolean }
    ) => {
      const shouldDebounce = options?.debounceCloud ?? true;

      // Always mirror immediately to localStorage so zero data is lost on reload/lock
      const localNext = storageUpsert(session);

      // Optimistically update React state (including preferences)
      setData((prev) => applySessionToState(prev ?? localNext, session));

      if (!user) return;

      const timers = pendingTimersRef.current;
      const pending = pendingSessionsRef.current;

      const existingTimer = timers.get(session.id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        timers.delete(session.id);
      }

      if (shouldDebounce) {
        pending.set(session.id, session);
        setSyncStatus("syncing");
        const timer = setTimeout(() => {
          timers.delete(session.id);
          const latest = pending.get(session.id);
          pending.delete(session.id);
          if (!latest) return;

          const uid = userRef.current?.uid;
          if (!uid) return;

          runCloudWrite(() => saveSessionCloud(uid, latest)).catch((err) =>
            console.error("Cloud upsert error:", err)
          );
        }, CLOUD_DEBOUNCE_MS);
        timers.set(session.id, timer);
      } else {
        pending.delete(session.id);
        await runCloudWrite(() => saveSessionCloud(user.uid, session));
      }
    },
    [user, runCloudWrite]
  );

  const addSession = useCallback(
    async (session: TrainingSession) => {
      if (user) {
        storageUpsert(session);
        setData((prev) => applySessionToState(prev, session));
        await runCloudWrite(() => saveSessionCloud(user.uid, session));
      } else {
        const next = storageAdd(session);
        setData({ ...next });
      }
    },
    [user, runCloudWrite]
  );

  const updateSession = useCallback(
    async (session: TrainingSession) => {
      if (user) {
        storageUpsert(session);
        setData((prev) => applySessionToState(prev, session));
        await runCloudWrite(() => saveSessionCloud(user.uid, session));
      } else {
        const next = storageUpdate(session);
        setData({ ...next });
      }
    },
    [user, runCloudWrite]
  );

  const deleteSession = useCallback(
    async (id: string) => {
      // Cancel any pending debounced write for the deleted session
      const existingTimer = pendingTimersRef.current.get(id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        pendingTimersRef.current.delete(id);
      }
      pendingSessionsRef.current.delete(id);

      if (user) {
        storageDelete(id);
        setData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            sessions: prev.sessions.filter((s) => s.id !== id),
          };
        });
        await runCloudWrite(() => deleteSessionCloud(user.uid, id));
      } else {
        const next = storageDelete(id);
        setData({ ...next });
      }
    },
    [user, runCloudWrite]
  );

  const saveTemplate = useCallback(
    async (template: WorkoutTemplate) => {
      if (user) {
        storageSaveTemplate(template);
        setData((prev) => {
          if (!prev) return null;
          const existing = prev.templates ?? [];
          const idx = existing.findIndex((t) => t.id === template.id);
          const next = (
            idx >= 0
              ? existing.map((t) => (t.id === template.id ? template : t))
              : [...existing, template]
          ).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
          return { ...prev, templates: next };
        });
        await runCloudWrite(() => saveTemplateCloud(user.uid, template));
      } else {
        const next = storageSaveTemplate(template);
        setData({ ...next });
      }
    },
    [user, runCloudWrite]
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      if (user) {
        storageDeleteTemplate(id);
        setData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            templates: (prev.templates ?? []).filter((t) => t.id !== id),
          };
        });
        await runCloudWrite(() => deleteTemplateCloud(user.uid, id));
      } else {
        const next = storageDeleteTemplate(id);
        setData({ ...next });
      }
    },
    [user, runCloudWrite]
  );

  const markTemplateUsed = useCallback(
    async (id: string) => {
      const now = new Date().toISOString();
      if (user) {
        const target = data?.templates?.find((t) => t.id === id);
        if (!target) return;
        const updated: WorkoutTemplate = { ...target, lastUsedAt: now };
        storageMarkTemplateUsed(id);
        setData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            templates: (prev.templates ?? []).map((t) =>
              t.id === id ? updated : t
            ),
          };
        });
        await runCloudWrite(() => saveTemplateCloud(user.uid, updated));
      } else {
        const next = storageMarkTemplateUsed(id);
        setData({ ...next });
      }
    },
    [user, data, runCloudWrite]
  );

  const updateProfile = useCallback(
    async (profile: UserProfile) => {
      const normalized = normalizeUserProfile(profile);
      const localNext = storageSaveProfile(normalized);
      setData((prev) =>
        prev ? { ...prev, profile: normalized } : { ...localNext }
      );
      if (user) {
        await runCloudWrite(() => saveProfileCloud(user.uid, normalized));
      }
    },
    [user, runCloudWrite]
  );

  const importSessions = useCallback(
    async (sessionsToImport: TrainingSession[]) => {
      if (user) {
        storageImportSessions(sessionsToImport);
        setData((prev) => {
          if (!prev) return null;
          const existingIds = new Set(prev.sessions.map((s) => s.id));
          const existingStravaIds = new Set<number>();
          for (const s of prev.sessions) {
            if (s.cardio?.stravaActivityId !== undefined) {
              existingStravaIds.add(s.cardio.stravaActivityId);
            }
          }
          let next: AppData | null = prev;
          for (const session of sessionsToImport) {
            const stravaId = session.cardio?.stravaActivityId;
            if (stravaId !== undefined) {
              if (existingStravaIds.has(stravaId)) continue;
              existingStravaIds.add(stravaId);
            }
            if (existingIds.has(session.id)) continue;
            existingIds.add(session.id);
            next = applySessionToState(next, session);
          }
          return next;
        });
        return await runCloudWrite(() =>
          importSessionsCloud(user.uid, sessionsToImport)
        );
      } else {
        const beforeCount = data?.sessions.length ?? loadData().sessions.length;
        const next = storageImportSessions(sessionsToImport);
        setData({ ...next });
        const importedCount = Math.max(0, next.sessions.length - beforeCount);
        return {
          importedCount,
          skippedCount: Math.max(0, sessionsToImport.length - importedCount),
        };
      }
    },
    [user, data, runCloudWrite]
  );

  const reset = useCallback(async () => {
    for (const timer of pendingTimersRef.current.values()) {
      clearTimeout(timer);
    }
    pendingTimersRef.current.clear();
    pendingSessionsRef.current.clear();

    if (user) {
      resetToSeed();
      await runCloudWrite(() => resetUserCloudData(user.uid));
    } else {
      const next = resetToSeed();
      setData({ ...next });
    }
  }, [user, runCloudWrite]);

  return {
    data,
    sessions: data?.sessions ?? [],
    customExercises: data?.customExercises ?? [],
    customCardioTypes: data?.customCardioTypes ?? [],
    isometricExercises: data?.isometricExercises ?? [],
    templates: data?.templates ?? [],
    profile: data?.profile ?? DEFAULT_USER_PROFILE,
    ready: ready && !authLoading,
    syncStatus,
    addSession,
    updateSession,
    upsertSession,
    deleteSession,
    saveTemplate,
    deleteTemplate,
    markTemplateUsed,
    updateProfile,
    importSessions,
    reset,
    refresh,
  };
}
