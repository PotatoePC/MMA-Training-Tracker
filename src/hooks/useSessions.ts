"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AppData,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "@/lib/types";
import {
  loadData,
  saveData,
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
  markLocalDirty,
  recordDeletedSession,
  recordDeletedTemplate,
  readSyncMeta,
  clearSyncMeta,
  mergeAppData,
} from "@/lib/storage";
import {
  fetchCloudDataOnce,
  pushLocalDataToCloud,
  resetUserCloudData,
} from "@/lib/firestore";
import { DEFAULT_USER_PROFILE, normalizeUserProfile } from "@/lib/rings";
import { useAuth } from "@/context/AuthContext";

const CLOUD_PULL_TIMEOUT_MS = 8000;

export function useSessions() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<AppData | null>(null);
  const [ready, setReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"synced" | "syncing" | "guest">(
    "guest"
  );

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const mountedRef = useRef(true);
  const syncedUidRef = useRef<string | null>(null);
  const syncingRef = useRef(false);

  /**
   * Pushes local changes to Firebase once (used on app hide/close, sign-out,
   * or manual Sync Now). Never runs mid-workout during typing.
   */
  const pushDirtyToCloud = useCallback(async (overrideUid?: string): Promise<boolean> => {
    const targetUid = overrideUid ?? userRef.current?.uid;
    if (!targetUid || syncingRef.current) return false;

    const meta = readSyncMeta();
    if (!meta.dirty) return true;

    syncingRef.current = true;
    if (mountedRef.current) setSyncStatus("syncing");

    try {
      await pushLocalDataToCloud(
        targetUid,
        loadData(),
        meta.deletedSessionIds,
        meta.deletedTemplateIds
      );
      clearSyncMeta();
      if (mountedRef.current) setSyncStatus("synced");
      return true;
    } catch (err) {
      console.error("Cloud backup error:", err);
      if (mountedRef.current) setSyncStatus("guest");
      return false;
    } finally {
      syncingRef.current = false;
    }
  }, []);

  /**
   * Full one-shot sync: pulls cloud snapshot, merges with localStorage,
   * saves the full merged dataset locally, and pushes any local-only changes.
   */
  const pullAndMergeOnce = useCallback(async (uid: string): Promise<boolean> => {
    if (syncingRef.current) return false;
    syncingRef.current = true;
    if (mountedRef.current) setSyncStatus("syncing");

    try {
      const cloudData = await Promise.race([
        fetchCloudDataOnce(uid),
        new Promise<AppData | null>((_, reject) =>
          setTimeout(() => reject(new Error("cloud_pull_timeout")), CLOUD_PULL_TIMEOUT_MS)
        ),
      ]);

      // Re-read latest localStorage right before merging so we never drop edits
      const latestLocal = loadData();
      const meta = readSyncMeta();
      const { merged, needsCloudPush } = mergeAppData(
        latestLocal,
        cloudData,
        meta.deletedSessionIds,
        meta.deletedTemplateIds
      );

      // Copy full merged dataset into localStorage so past workouts are always local
      saveData(merged);
      if (mountedRef.current) {
        setData(merged);
      }

      if (needsCloudPush || meta.dirty) {
        await pushLocalDataToCloud(
          uid,
          merged,
          meta.deletedSessionIds,
          meta.deletedTemplateIds
        );
        clearSyncMeta();
      }

      if (mountedRef.current) setSyncStatus("synced");
      return true;
    } catch (err) {
      console.error("Initial cloud sync error (staying local):", err);
      if (mountedRef.current) setSyncStatus("guest");
      return false;
    } finally {
      syncingRef.current = false;
    }
  }, []);

  // Backup dirty local data to cloud when hiding/closing the app
  useEffect(() => {
    mountedRef.current = true;

    const handleHide = () => {
      if (document.visibilityState === "hidden") {
        void pushDirtyToCloud();
      }
    };
    const handleLeave = () => {
      void pushDirtyToCloud();
    };

    document.addEventListener("visibilitychange", handleHide);
    window.addEventListener("pagehide", handleLeave);
    window.addEventListener("beforeunload", handleLeave);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", handleHide);
      window.removeEventListener("pagehide", handleLeave);
      window.removeEventListener("beforeunload", handleLeave);
      void pushDirtyToCloud();
    };
  }, [pushDirtyToCloud]);

  // Boot locally immediately; pull from Firebase ONCE on login / app open
  useEffect(() => {
    if (authLoading) return;

    const localSnapshot = loadData();
    queueMicrotask(() => {
      if (!mountedRef.current) return;
      setData((prev) => prev ?? localSnapshot);
      setReady(true);
    });

    if (user) {
      if (syncedUidRef.current !== user.uid) {
        syncedUidRef.current = user.uid;
        void pullAndMergeOnce(user.uid);
      }
    } else {
      syncedUidRef.current = null;
      queueMicrotask(() => {
        if (!mountedRef.current) return;
        setData(loadData());
        setSyncStatus("guest");
      });
    }
  }, [user, authLoading, pullAndMergeOnce]);

  const refresh = useCallback(() => {
    setData(loadData());
  }, []);

  const syncNow = useCallback(async (): Promise<boolean> => {
    const uid = userRef.current?.uid;
    if (!uid) return false;
    return await pullAndMergeOnce(uid);
  }, [pullAndMergeOnce]);

  // --- All mutations are 100% local-first (instant localStorage, zero mid-workout cloud writes) ---

  const upsertSession = useCallback(
    async (
      session: TrainingSession,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      _options?: { debounceCloud?: boolean }
    ) => {
      const stamped: TrainingSession = {
        ...session,
        updatedAt: new Date().toISOString(),
      };
      const next = storageUpsert(stamped);
      markLocalDirty({ restoredSessionId: stamped.id });
      setData({ ...next });
    },
    []
  );

  const addSession = useCallback(async (session: TrainingSession) => {
    const stamped: TrainingSession = {
      ...session,
      updatedAt: session.updatedAt ?? new Date().toISOString(),
    };
    const next = storageAdd(stamped);
    markLocalDirty({ restoredSessionId: stamped.id });
    setData({ ...next });
  }, []);

  const updateSession = useCallback(async (session: TrainingSession) => {
    const stamped: TrainingSession = {
      ...session,
      updatedAt: new Date().toISOString(),
    };
    const next = storageUpdate(stamped);
    markLocalDirty({ restoredSessionId: stamped.id });
    setData({ ...next });
  }, []);

  const deleteSession = useCallback(async (id: string) => {
    const next = storageDelete(id);
    recordDeletedSession(id);
    setData({ ...next });
  }, []);

  const saveTemplate = useCallback(async (template: WorkoutTemplate) => {
    const stamped: WorkoutTemplate = {
      ...template,
      updatedAt: new Date().toISOString(),
    };
    const next = storageSaveTemplate(stamped);
    markLocalDirty({ restoredTemplateId: stamped.id });
    setData({ ...next });
  }, []);

  const deleteTemplate = useCallback(async (id: string) => {
    const next = storageDeleteTemplate(id);
    recordDeletedTemplate(id);
    setData({ ...next });
  }, []);

  const markTemplateUsed = useCallback(async (id: string) => {
    const next = storageMarkTemplateUsed(id);
    markLocalDirty({ restoredTemplateId: id });
    setData({ ...next });
  }, []);

  const updateProfile = useCallback(async (profile: UserProfile) => {
    const normalized = normalizeUserProfile(profile);
    const next = storageSaveProfile(normalized);
    markLocalDirty();
    setData({ ...next });
  }, []);

  const importSessions = useCallback(
    async (sessionsToImport: TrainingSession[]) => {
      const beforeCount = loadData().sessions.length;
      const next = storageImportSessions(sessionsToImport);
      markLocalDirty();
      setData({ ...next });
      const importedCount = Math.max(0, next.sessions.length - beforeCount);
      return {
        importedCount,
        skippedCount: Math.max(0, sessionsToImport.length - importedCount),
      };
    },
    []
  );

  const reset = useCallback(async () => {
    const next = resetToSeed();
    clearSyncMeta();
    setData({ ...next });
    const uid = userRef.current?.uid;
    if (uid) {
      setSyncStatus("syncing");
      try {
        await resetUserCloudData(uid);
        if (mountedRef.current) setSyncStatus("synced");
      } catch (err) {
        console.error("Cloud reset error:", err);
        if (mountedRef.current) setSyncStatus("guest");
      }
    }
  }, []);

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
    syncNow,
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
