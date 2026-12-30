"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  Dumbbell,
  History,
  Copy,
  Timer,
  Repeat,
  Check,
  Loader2,
  BookmarkPlus,
  X,
} from "lucide-react";
import type {
  StrengthExercise,
  StrengthSessionData,
  TrainingSession,
  ExerciseMode,
} from "@/lib/types";
import { generateId, formatDurationSeconds } from "@/lib/formulas";
import {
  getLastExercisePerformance,
  formatPrevSet,
  type PreviousSetData,
} from "@/lib/history";
import {
  dedupeExerciseNames,
  normalizeExerciseKey,
  pickPreferredExerciseLabel,
} from "@/lib/exercises";
import { predictExerciseTarget } from "@/lib/predictor";
import { PredictionPanel } from "./PredictionPanel";

interface StrengthFormProps {
  customExercises: string[];
  isometricExercises?: string[];
  sessions?: TrainingSession[];
  dateKey?: string;
  excludeSessionId?: string;
  initial?: StrengthSessionData;
  saveState?: "idle" | "saving" | "saved";
  onAutoSave?: (data: StrengthSessionData) => void;
  onSaveAsTemplate?: (name: string, data: StrengthSessionData) => void;
  onSubmit: (data: StrengthSessionData) => void;
  onCancel: () => void;
  onDiscard?: () => void;
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function emptySet() {
  return { id: generateId(), weightKg: 0, reps: 0, timeSeconds: 0 };
}

function emptyExercise(name = "", mode: ExerciseMode = "reps"): StrengthExercise {
  return {
    id: generateId(),
    name,
    mode,
    sets: [emptySet()],
  };
}

function hasMeaningfulStrengthData(exercises: StrengthExercise[]): boolean {
  return exercises.some(
    (ex) =>
      ex.name.trim().length > 0 ||
      ex.sets.some(
        (s) => s.weightKg > 0 || (s.reps ?? 0) > 0 || (s.timeSeconds ?? 0) > 0
      )
  );
}

function toDraftPayload(exercises: StrengthExercise[]): StrengthSessionData {
  return {
    exercises: exercises.map((ex) => {
      const isIso = ex.mode === "isometric";
      return {
        id: ex.id,
        name: ex.name,
        mode: isIso ? "isometric" : "reps",
        sets: ex.sets.map((s) => ({
          id: s.id,
          weightKg: s.weightKg,
          ...(isIso ? { timeSeconds: s.timeSeconds ?? 0 } : { reps: s.reps ?? 0 }),
        })),
      };
    }),
  };
}

export function StrengthForm({
  customExercises,
  isometricExercises = [],
  sessions = [],
  dateKey,
  excludeSessionId,
  initial,
  saveState = "idle",
  onAutoSave,
  onSaveAsTemplate,
  onSubmit,
  onCancel,
  onDiscard,
}: StrengthFormProps) {
  const targetDate = dateKey || getTodayDateKey();

  const historySessions = useMemo(
    () =>
      excludeSessionId
        ? sessions.filter((s) => s.id !== excludeSessionId)
        : sessions,
    [sessions, excludeSessionId]
  );

  const uniqueCustomExercises = useMemo(
    () => dedupeExerciseNames(customExercises),
    [customExercises]
  );

  const canonicalNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const name of uniqueCustomExercises) {
      map.set(normalizeExerciseKey(name), name);
    }
    return map;
  }, [uniqueCustomExercises]);

  const resolveCanonicalName = (rawName: string): string => {
    const trimmed = rawName.trim();
    if (!trimmed) return "";
    const existing = canonicalNameMap.get(normalizeExerciseKey(trimmed));
    return existing ? pickPreferredExerciseLabel(existing, trimmed) : trimmed;
  };

  // Helper to determine if an exercise is saved as isometric
  const isIsometricExercise = (name: string): boolean => {
    const clean = normalizeExerciseKey(name);
    if (!clean) return false;

    if (isometricExercises.some((n) => normalizeExerciseKey(n) === clean)) {
      return true;
    }

    for (let i = historySessions.length - 1; i >= 0; i--) {
      const s = historySessions[i];
      if (s.type === "strength" && s.strength?.exercises) {
        const match = s.strength.exercises.find(
          (e) => normalizeExerciseKey(e.name) === clean
        );
        if (match?.mode === "isometric") return true;
        if (match?.mode === "reps") return false;
      }
    }

    return false;
  };

  const [exercises, setExercises] = useState<StrengthExercise[]>(() => {
    if (initial?.exercises?.length) {
      return initial.exercises.map((ex) => ({
        id: ex.id,
        name: ex.name,
        mode: ex.mode ?? (isIsometricExercise(ex.name) ? "isometric" : "reps"),
        sets: ex.sets?.length
          ? ex.sets.map((s) => ({
              id: s.id,
              weightKg: s.weightKg,
              reps: s.reps ?? 0,
              timeSeconds: s.timeSeconds ?? 0,
            }))
          : [emptySet()],
      }));
    }
    return [emptyExercise()];
  });

  const [newExerciseName, setNewExerciseName] = useState("");
  const [newExerciseMode, setNewExerciseMode] = useState<ExerciseMode>("reps");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Inline Save as Template state
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateSavedFlash, setTemplateSavedFlash] = useState(false);

  // Instant auto-save (skip initial mount so blank forms never create empty records)
  const didMountRef = useRef(false);
  const onAutoSaveRef = useRef(onAutoSave);

  useEffect(() => {
    onAutoSaveRef.current = onAutoSave;
  }, [onAutoSave]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!onAutoSaveRef.current) return;
    if (!hasMeaningfulStrengthData(exercises)) return;
    onAutoSaveRef.current(toDraftPayload(exercises));
  }, [exercises]);

  // Previous session history keyed by normalized exercise name
  const exerciseHistories = useMemo(() => {
    const map: Record<string, ReturnType<typeof getLastExercisePerformance>> = {};
    for (const ex of exercises) {
      const key = normalizeExerciseKey(ex.name);
      if (key && !(key in map)) {
        map[key] = getLastExercisePerformance(
          ex.name,
          historySessions,
          targetDate,
          excludeSessionId
        );
      }
    }
    for (const name of uniqueCustomExercises) {
      const key = normalizeExerciseKey(name);
      if (key && !(key in map)) {
        map[key] = getLastExercisePerformance(
          name,
          historySessions,
          targetDate,
          excludeSessionId
        );
      }
    }
    return map;
  }, [exercises, uniqueCustomExercises, historySessions, targetDate, excludeSessionId]);

  // Smart predictions keyed by normalized exercise name + mode
  const exercisePredictions = useMemo(() => {
    const map: Record<string, ReturnType<typeof predictExerciseTarget>> = {};
    for (const ex of exercises) {
      const cleanName = ex.name.trim();
      if (!cleanName) continue;
      const mode: ExerciseMode = ex.mode === "isometric" ? "isometric" : "reps";
      const key = `${normalizeExerciseKey(cleanName)}::${mode}`;
      if (!(key in map)) {
        map[key] = predictExerciseTarget(
          cleanName,
          mode,
          historySessions,
          targetDate
        );
      }
    }
    return map;
  }, [exercises, historySessions, targetDate]);

  const updateExercise = (id: string, patch: Partial<StrengthExercise>) => {
    setValidationError(null);
    setExercises((prev) =>
      prev.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex))
    );
  };

  const toggleMode = (exId: string, mode: ExerciseMode) => {
    setExercises((prev) =>
      prev.map((ex) => (ex.id === exId ? { ...ex, mode } : ex))
    );
  };

  const updateSet = (
    exId: string,
    setId: string,
    field: "weightKg" | "reps" | "timeSeconds",
    value: number
  ) => {
    setValidationError(null);
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId ? { ...s, [field]: value } : s
          ),
        };
      })
    );
  };

  const updateSetValues = (
    exId: string,
    setId: string,
    values: { weightKg?: number; reps?: number; timeSeconds?: number }
  ) => {
    setValidationError(null);
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId ? { ...s, ...values } : s
          ),
        };
      })
    );
  };

  const applyPrediction = (
    exId: string,
    values: { weightKg: number; reps?: number; timeSeconds?: number }
  ) => {
    setValidationError(null);
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const isIso = ex.mode === "isometric";
        const emptyIdx = ex.sets.findIndex((s) =>
          isIso
            ? s.weightKg <= 0 && (s.timeSeconds ?? 0) <= 0
            : s.weightKg <= 0 && (s.reps ?? 0) <= 0
        );

        const nextPatch = {
          weightKg: values.weightKg,
          ...(isIso
            ? { timeSeconds: values.timeSeconds ?? 0 }
            : { reps: values.reps ?? 0 }),
        };

        if (emptyIdx !== -1) {
          return {
            ...ex,
            sets: ex.sets.map((s, idx) =>
              idx === emptyIdx ? { ...s, ...nextPatch } : s
            ),
          };
        }

        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              id: generateId(),
              weightKg: values.weightKg,
              reps: isIso ? 0 : values.reps ?? 0,
              timeSeconds: isIso ? values.timeSeconds ?? 0 : 0,
            },
          ],
        };
      })
    );
  };

  const addSet = (exId: string) => {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === exId ? { ...ex, sets: [...ex.sets, emptySet()] } : ex
      )
    );
  };

  const removeSet = (exId: string, setId: string) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const next = ex.sets.filter((s) => s.id !== setId);
        return { ...ex, sets: next.length ? next : [emptySet()] };
      })
    );
  };

  const removeExercise = (id: string) => {
    setExercises((prev) => {
      const next = prev.filter((e) => e.id !== id);
      return next.length ? next : [emptyExercise()];
    });
  };

  const copyAllLastSets = (exId: string, prevSets: PreviousSetData[]) => {
    setValidationError(null);
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: prevSets.map((ps) => ({
            id: generateId(),
            weightKg: ps.weightKg,
            reps: ps.reps ?? 0,
            timeSeconds: ps.timeSeconds ?? 0,
          })),
        };
      })
    );
  };

  const handleNameChange = (exId: string, newName: string) => {
    const isIso = isIsometricExercise(newName);
    updateExercise(exId, {
      name: newName,
      ...(isIso ? { mode: "isometric" } : {}),
    });
  };

  const addNamedExercise = (nameToAdd?: string, preferredMode?: ExerciseMode) => {
    const rawName = (nameToAdd ?? newExerciseName).trim();
    if (!rawName) return;

    const name = resolveCanonicalName(rawName);
    const mode =
      preferredMode ??
      (isIsometricExercise(name) ? "isometric" : newExerciseMode);

    setValidationError(null);
    setExercises((prev) => {
      if (
        prev.length === 1 &&
        !prev[0].name.trim() &&
        prev[0].sets.every((s) => !s.weightKg && !s.reps && !s.timeSeconds)
      ) {
        return [emptyExercise(name, mode)];
      }
      return [...prev, emptyExercise(name, mode)];
    });

    if (!nameToAdd) {
      setNewExerciseName("");
    }
  };

  const handleSaveTemplate = () => {
    if (!onSaveAsTemplate) return;
    const trimmed = templateName.trim();
    if (!trimmed) {
      setTemplateError("Enter a template name.");
      return;
    }

    const namedExercises = exercises
      .filter((ex) => ex.name.trim().length > 0)
      .map((ex) => {
        const isIso = ex.mode === "isometric";
        return {
          id: ex.id,
          name: resolveCanonicalName(ex.name),
          mode: isIso ? ("isometric" as const) : ("reps" as const),
          sets: ex.sets.map((s) => ({
            id: s.id,
            weightKg: s.weightKg,
            ...(isIso ? { timeSeconds: s.timeSeconds ?? 0 } : { reps: s.reps ?? 0 }),
          })),
        };
      });

    if (!namedExercises.length) {
      setTemplateError("Add at least one named exercise first.");
      return;
    }

    onSaveAsTemplate(trimmed, { exercises: namedExercises });
    setTemplateName("");
    setTemplateError(null);
    setTemplateOpen(false);
    setTemplateSavedFlash(true);
    window.setTimeout(() => setTemplateSavedFlash(false), 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = exercises
      .map((ex) => {
        const isIso = ex.mode === "isometric";
        return {
          id: ex.id,
          name: resolveCanonicalName(ex.name),
          mode: isIso ? ("isometric" as const) : ("reps" as const),
          sets: ex.sets
            .filter((s) =>
              isIso
                ? s.weightKg > 0 || (s.timeSeconds ?? 0) > 0
                : s.weightKg > 0 || (s.reps ?? 0) > 0
            )
            .map((s) => ({
              id: s.id,
              weightKg: s.weightKg,
              ...(isIso
                ? { timeSeconds: s.timeSeconds ?? 0 }
                : { reps: s.reps ?? 0 }),
            })),
        };
      })
      .filter((ex) => ex.name && ex.sets.length > 0);

    if (!cleaned.length) {
      setValidationError("Log at least one exercise with a weight, rep, or hold value.");
      return;
    }
    onSubmit({ exercises: cleaned });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Header with Live Save Indicator & Save as Template */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sky-400">
          <Dumbbell className="h-5 w-5" />
          <h3 className="font-display text-lg font-semibold">Strength Session</h3>
        </div>

        <div className="flex items-center gap-2">
          {onAutoSave && saveState === "saving" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
              <Loader2 className="h-3 w-3 animate-spin text-sky-400" />
              Saving…
            </span>
          )}
          {onAutoSave && saveState === "saved" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Saved <Check className="h-3 w-3" />
            </span>
          )}
          {onSaveAsTemplate && (
            <button
              type="button"
              onClick={() => {
                setTemplateOpen((prev) => !prev);
                setTemplateError(null);
              }}
              className={[
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-95",
                templateSavedFlash
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                  : "border-[var(--line-strong)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-sky-500/40 hover:text-sky-300",
              ].join(" ")}
            >
              {templateSavedFlash ? (
                <>
                  <Check className="h-3 w-3" />
                  Template saved
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3 w-3" />
                  Save template
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline Save as Template panel */}
      {onSaveAsTemplate && templateOpen && (
        <div className="space-y-2 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-sky-300">
              Save workout as reusable template
            </span>
            <button
              type="button"
              onClick={() => {
                setTemplateOpen(false);
                setTemplateError(null);
              }}
              className="rounded p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
              aria-label="Cancel saving template"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={templateName}
              onChange={(e) => {
                setTemplateName(e.target.value);
                setTemplateError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSaveTemplate();
                }
              }}
              placeholder="e.g. Push Day A"
              className="flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/50"
            />
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
            >
              Save
            </button>
          </div>
          {templateError && (
            <p className="text-[11px] text-rose-400">{templateError}</p>
          )}
        </div>
      )}

      {/* Quick-add exercises */}
      {uniqueCustomExercises.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
            <span>Quick-add exercise</span>
            <span className="flex items-center gap-3 text-[10px] font-normal normal-case text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1 text-sky-400">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Reps
              </span>
              <span className="inline-flex items-center gap-1 text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Isometric
              </span>
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {uniqueCustomExercises.map((name) => {
              const isIso = isIsometricExercise(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => addNamedExercise(name, isIso ? "isometric" : "reps")}
                  className={[
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition active:scale-95",
                    isIso
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                      : "border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20",
                  ].join(" ")}
                  title={
                    isIso
                      ? "Isometric exercise (Auto-adds as time & weight)"
                      : "Reps exercise"
                  }
                >
                  {isIso ? (
                    <Timer className="h-3 w-3 shrink-0 text-amber-400" />
                  ) : (
                    <span className="text-sky-400/80">+</span>
                  )}
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Add custom exercise row */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={newExerciseName}
            onChange={(e) => setNewExerciseName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addNamedExercise();
              }
            }}
            placeholder="New exercise name…"
            className="flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/50 focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="button"
            onClick={() => addNamedExercise()}
            className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
            title="Add exercise"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <span className="text-[11px] text-[var(--ink-muted)]">Default mode for new:</span>
          <button
            type="button"
            onClick={() => setNewExerciseMode("reps")}
            className={[
              "rounded-lg px-2 py-0.5 text-xs font-medium transition",
              newExerciseMode === "reps"
                ? "border border-sky-500/30 bg-sky-500/20 font-semibold text-sky-300"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]",
            ].join(" ")}
          >
            Weight &amp; Reps
          </button>
          <button
            type="button"
            onClick={() => setNewExerciseMode("isometric")}
            className={[
              "flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium transition",
              newExerciseMode === "isometric"
                ? "border border-amber-500/30 bg-amber-500/20 font-semibold text-amber-300"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]",
            ].join(" ")}
          >
            <Timer className="h-3 w-3" /> Isometric
          </button>
        </div>
      </div>

      {/* Exercises list */}
      <div className="space-y-4">
        {exercises.map((ex, exIdx) => {
          const isIso = ex.mode === "isometric";
          const effectiveMode: ExerciseMode = isIso ? "isometric" : "reps";
          const normKey = normalizeExerciseKey(ex.name);
          const history = normKey ? exerciseHistories[normKey] ?? null : null;
          const prediction = normKey
            ? exercisePredictions[`${normKey}::${effectiveMode}`] ?? null
            : null;

          return (
            <div
              key={ex.id}
              className={[
                "rounded-2xl border p-4 transition-all",
                isIso
                  ? "border-amber-500/30 bg-[var(--bg-elevated)]/90 shadow-sm shadow-amber-950/20 ring-1 ring-amber-500/10"
                  : "border-[var(--line-subtle)] bg-[var(--bg-elevated)]/80",
              ].join(" ")}
            >
              {/* Exercise Name Input */}
              <div className="mb-2.5 flex items-center gap-2">
                <input
                  type="text"
                  value={ex.name}
                  onChange={(e) => handleNameChange(ex.id, e.target.value)}
                  placeholder={`Exercise ${exIdx + 1}`}
                  className="flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/50"
                />
                <button
                  type="button"
                  onClick={() => removeExercise(ex.id)}
                  className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-red-500/10 hover:text-red-400"
                  title="Remove exercise"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Mode Toggle: Weight & Reps vs Isometric */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleMode(ex.id, "reps")}
                    className={[
                      "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                      !isIso
                        ? "bg-sky-500 font-semibold text-[var(--accent-ink)] shadow-sm"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                    ].join(" ")}
                  >
                    <Repeat className="h-3 w-3" />
                    <span>Weight &amp; Reps</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMode(ex.id, "isometric")}
                    className={[
                      "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                      isIso
                        ? "bg-amber-500 font-semibold text-[#1a1204] shadow-sm"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                    ].join(" ")}
                  >
                    <Timer className="h-3 w-3" />
                    <span>Isometric</span>
                  </button>
                </div>

                {isIso && (
                  <span className="hidden items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30 sm:inline-flex">
                    <Timer className="h-2.5 w-2.5" /> Hold
                  </span>
                )}
              </div>

              {/* Prediction Panel */}
              {prediction && (
                <div className="mb-3">
                  <PredictionPanel
                    prediction={prediction}
                    mode={effectiveMode}
                    sessions={historySessions}
                    targetDate={targetDate}
                    onApply={(values) => applyPrediction(ex.id, values)}
                  />
                </div>
              )}

              {/* Previous session banner */}
              {history ? (
                <div
                  className={[
                    "mb-3 flex items-center justify-between rounded-xl border px-3 py-2 text-xs",
                    isIso
                      ? "border-amber-500/25 bg-amber-500/10 text-amber-200"
                      : "border-sky-500/20 bg-sky-500/10 text-[var(--ink-secondary)]",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-2">
                    <History
                      className={[
                        "h-3.5 w-3.5 shrink-0",
                        isIso ? "text-amber-400" : "text-sky-400",
                      ].join(" ")}
                    />
                    <span>
                      Last:{" "}
                      <strong className="font-semibold text-[var(--ink-primary)]">
                        {history.formattedDate}
                      </strong>
                      {isIso && history.totalTimeSeconds ? (
                        <span className="ml-1.5 font-medium text-amber-300">
                          · {formatDurationSeconds(history.totalTimeSeconds)} hold
                        </span>
                      ) : null}
                      <span className="ml-1.5 hidden text-[var(--ink-muted)] sm:inline">
                        ({history.sets.length}{" "}
                        {history.sets.length === 1 ? "set" : "sets"})
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyAllLastSets(ex.id, history.sets)}
                    className={[
                      "flex items-center gap-1 font-semibold transition active:scale-95",
                      isIso
                        ? "text-amber-400 hover:text-amber-300"
                        : "text-sky-400 hover:text-sky-300",
                    ].join(" ")}
                    title="Copy all sets, weights, and times/reps from last session"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy all</span>
                  </button>
                </div>
              ) : ex.name.trim() ? (
                <div className="mb-3 flex items-center gap-1.5 px-1 text-[11px] text-[var(--ink-muted)]">
                  <span>First time logging this exercise</span>
                </div>
              ) : null}

              {/* Sets Table Header */}
              <div className="mb-2 grid grid-cols-[20px_1fr_1fr_1fr_28px] items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                <span className="text-center">Set</span>
                <span className="text-center">Previous</span>
                <span>Weight (kg)</span>
                <span>{isIso ? "Time (sec)" : "Reps"}</span>
                <span />
              </div>

              {/* Sets List */}
              {ex.sets.map((set, setIdx) => {
                const prevSet = history?.sets[setIdx];

                return (
                  <div
                    key={set.id}
                    className="mb-2 grid grid-cols-[20px_1fr_1fr_1fr_28px] items-center gap-2"
                  >
                    {/* Set Number */}
                    <span className="text-center text-xs font-semibold tabular-nums text-[var(--ink-muted)]">
                      {setIdx + 1}
                    </span>

                    {/* Previous Set (Click to autofill this set) */}
                    {prevSet ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateSetValues(ex.id, set.id, {
                            weightKg: prevSet.weightKg,
                            reps: prevSet.reps,
                            timeSeconds: prevSet.timeSeconds,
                          })
                        }
                        title="Click to copy into inputs"
                        className={[
                          "group flex h-[34px] w-full items-center justify-center gap-0.5 rounded-lg border px-1 text-[11px] font-medium tabular-nums transition sm:text-xs",
                          isIso
                            ? "border-amber-500/20 bg-amber-500/10 text-amber-200 hover:border-amber-500/50 hover:bg-amber-500/20 hover:text-amber-100"
                            : "border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-sky-500/50 hover:bg-sky-500/15 hover:text-sky-300",
                        ].join(" ")}
                      >
                        <span className="truncate">
                          {formatPrevSet(prevSet, effectiveMode)}
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-[34px] items-center justify-center text-xs text-[var(--ink-muted)]">
                        —
                      </div>
                    )}

                    {/* Weight Input (kg) */}
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={set.weightKg || ""}
                      onChange={(e) =>
                        updateSet(
                          ex.id,
                          set.id,
                          "weightKg",
                          parseFloat(e.target.value) || 0
                        )
                      }
                      className="h-[34px] w-full rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] px-2 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/50"
                      placeholder={prevSet ? String(prevSet.weightKg) : "0"}
                      title="Weight (kg) — enter 0 for bodyweight"
                    />

                    {/* Reps or Time Input */}
                    {isIso ? (
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={set.timeSeconds || ""}
                          onChange={(e) =>
                            updateSet(
                              ex.id,
                              set.id,
                              "timeSeconds",
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="h-[34px] w-full rounded-lg border border-amber-500/30 bg-[var(--bg-surface)] px-2 text-sm tabular-nums text-amber-200 placeholder:text-[var(--ink-muted)] outline-none focus:border-amber-500/60"
                          placeholder={
                            prevSet?.timeSeconds
                              ? String(prevSet.timeSeconds)
                              : "sec"
                          }
                          title="Hold time in seconds"
                        />
                        {(set.timeSeconds ?? 0) >= 60 && (
                          <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-medium tabular-nums text-amber-400/80">
                            {formatDurationSeconds(set.timeSeconds!)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={set.reps || ""}
                        onChange={(e) =>
                          updateSet(
                            ex.id,
                            set.id,
                            "reps",
                            parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="h-[34px] w-full rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] px-2 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/50"
                        placeholder={prevSet ? String(prevSet.reps) : "0"}
                        title="Reps"
                      />
                    )}

                    {/* Delete Set Button */}
                    <button
                      type="button"
                      onClick={() => removeSet(ex.id, set.id)}
                      className="flex h-[34px] w-[28px] items-center justify-center rounded-lg text-[var(--ink-muted)] transition hover:bg-red-500/10 hover:text-red-400"
                      title="Delete set"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => addSet(ex.id)}
                className={[
                  "mt-1 flex items-center gap-1 text-xs font-medium transition",
                  isIso
                    ? "text-amber-400 hover:text-amber-300"
                    : "text-sky-400 hover:text-sky-300",
                ].join(" ")}
              >
                <Plus className="h-3.5 w-3.5" /> Add set
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() =>
          setExercises((prev) => [...prev, emptyExercise("", newExerciseMode)])
        }
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-500/30 bg-sky-500/5 py-2.5 text-sm font-medium text-sky-400 hover:bg-sky-500/10"
      >
        <Plus className="h-4 w-4" /> Add exercise
      </button>

      {validationError && (
        <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {validationError}
        </p>
      )}

      {/* Footer */}
      {onAutoSave ? (
        <div className="flex items-center gap-3 pt-2">
          {onDiscard ? (
            confirmDiscard ? (
              <div className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2">
                <span className="text-xs font-medium text-rose-200">Discard?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={onDiscard}
                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-[#eef1f6] hover:bg-rose-500"
                  >
                    Yes
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                className="flex-1 rounded-xl border border-[var(--line-strong)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
              >
                Discard
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-[var(--line-strong)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="flex-1 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-[var(--accent-ink)] shadow-sm hover:bg-[var(--accent-hover)]"
          >
            Done
          </button>
        </div>
      ) : (
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[var(--line-strong)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-[var(--accent-ink)] shadow-sm hover:bg-[var(--accent-hover)]"
          >
            Save Session
          </button>
        </div>
      )}
    </form>
  );
}
