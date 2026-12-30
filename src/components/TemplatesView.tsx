"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Dumbbell,
  LayoutTemplate,
  Minus,
  Pencil,
  Play,
  Plus,
  Repeat,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import type {
  ExerciseMode,
  TemplateExercise,
  WorkoutTemplate,
} from "@/lib/types";
import { generateId } from "@/lib/formulas";
import {
  dedupeExerciseNames,
  normalizeExerciseKey,
} from "@/lib/exercises";
import {
  MAX_TARGET_SETS,
  MIN_TARGET_SETS,
  clampTargetSets,
  duplicateTemplate,
} from "@/lib/templates";

export interface TemplatesViewProps {
  templates: WorkoutTemplate[];
  customExercises: string[];
  isometricExercises?: string[];
  onSave: (template: WorkoutTemplate) => void;
  onDelete: (id: string) => void;
  onLaunchTemplate: (template: WorkoutTemplate) => void;
}

interface StarterPreset {
  name: string;
  description: string;
  exercises: { name: string; mode: ExerciseMode; targetSets: number; notes?: string }[];
}

const STARTER_PRESETS: StarterPreset[] = [
  {
    name: "Push",
    description: "Chest, shoulders, and triceps",
    exercises: [
      { name: "Bench Press", mode: "reps", targetSets: 4 },
      { name: "Overhead Press", mode: "reps", targetSets: 3 },
      { name: "Dips", mode: "reps", targetSets: 3 },
    ],
  },
  {
    name: "Pull",
    description: "Back, rear delts, and grip",
    exercises: [
      { name: "Pull-Ups", mode: "reps", targetSets: 4 },
      { name: "Barbell Row", mode: "reps", targetSets: 4 },
      { name: "Dead Hang", mode: "isometric", targetSets: 3, notes: "Max hold" },
    ],
  },
  {
    name: "Legs",
    description: "Lower-body strength and stability",
    exercises: [
      { name: "Barbell Back Squat", mode: "reps", targetSets: 4 },
      { name: "Romanian Deadlift", mode: "reps", targetSets: 3 },
      { name: "Wall Sit", mode: "isometric", targetSets: 3 },
    ],
  },
  {
    name: "Fight Conditioning",
    description: "Core bracing, grip, and full-body strength",
    exercises: [
      { name: "Deadlift", mode: "reps", targetSets: 3 },
      { name: "Pull-Ups", mode: "reps", targetSets: 3 },
      { name: "Plank", mode: "isometric", targetSets: 3 },
      { name: "Dead Hang", mode: "isometric", targetSets: 2 },
    ],
  },
];

function formatLastUsed(iso?: string): string {
  if (!iso) return "Never used";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Never used";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);

  if (diffDays <= 0) return "Used today";
  if (diffDays === 1) return "Used yesterday";
  if (diffDays < 7) return `Used ${diffDays}d ago`;

  return `Used ${date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  })}`;
}

export function TemplatesView({
  templates,
  customExercises,
  isometricExercises = [],
  onSave,
  onDelete,
  onLaunchTemplate,
}: TemplatesViewProps) {
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline editor state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [exercises, setExercises] = useState<TemplateExercise[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [customMode, setCustomMode] = useState<ExerciseMode>("reps");
  const [formError, setFormError] = useState<string | null>(null);

  const uniqueCustomExercises = useMemo(
    () => dedupeExerciseNames(customExercises),
    [customExercises]
  );

  const isometricKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of isometricExercises) {
      const key = normalizeExerciseKey(item);
      if (key) set.add(key);
    }
    return set;
  }, [isometricExercises]);

  const detectMode = (exerciseName: string, fallback: ExerciseMode = "reps"): ExerciseMode => {
    const key = normalizeExerciseKey(exerciseName);
    if (key && isometricKeySet.has(key)) return "isometric";
    return fallback;
  };

  const addedExerciseKeys = useMemo(() => {
    const set = new Set<string>();
    for (const ex of exercises) {
      const key = normalizeExerciseKey(ex.name);
      if (key) set.add(key);
    }
    return set;
  }, [exercises]);

  const resetForm = () => {
    setEditingTemplateId(null);
    setIsFormOpen(false);
    setName("");
    setDescription("");
    setExercises([]);
    setCustomInput("");
    setCustomMode("reps");
    setFormError(null);
  };

  const openCreateForm = (preset?: StarterPreset) => {
    setConfirmDeleteId(null);
    setEditingTemplateId(null);
    setName(preset?.name ?? "");
    setDescription(preset?.description ?? "");
    setExercises(
      preset
        ? preset.exercises.map((ex) => ({
            id: generateId(),
            name: ex.name,
            mode: detectMode(ex.name, ex.mode),
            targetSets: clampTargetSets(ex.targetSets),
            ...(ex.notes ? { notes: ex.notes } : {}),
          }))
        : []
    );
    setCustomInput("");
    setCustomMode("reps");
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (template: WorkoutTemplate) => {
    setConfirmDeleteId(null);
    setEditingTemplateId(template.id);
    setName(template.name);
    setDescription(template.description ?? "");
    setExercises(
      template.exercises.map((ex) => ({
        id: ex.id || generateId(),
        name: ex.name,
        mode: ex.mode === "isometric" ? "isometric" : "reps",
        targetSets: clampTargetSets(ex.targetSets),
        ...(ex.notes ? { notes: ex.notes } : {}),
      }))
    );
    setCustomInput("");
    setCustomMode("reps");
    setFormError(null);
    setIsFormOpen(true);
  };

  const addExercise = (rawName: string, modeOverride?: ExerciseMode) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const mode = modeOverride ?? detectMode(trimmed, customMode);
    setExercises((prev) => [
      ...prev,
      {
        id: generateId(),
        name: trimmed,
        mode,
        targetSets: 3,
      },
    ]);
    setFormError(null);
  };

  const handleAddCustom = () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    const autoMode = isometricKeySet.has(normalizeExerciseKey(trimmed))
      ? "isometric"
      : customMode;
    addExercise(trimmed, autoMode);
    setCustomInput("");
  };

  const updateExercise = (id: string, patch: Partial<TemplateExercise>) => {
    setExercises((prev) =>
      prev.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex))
    );
  };

  const stepSets = (id: string, delta: number) => {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === id
          ? { ...ex, targetSets: clampTargetSets(ex.targetSets + delta) }
          : ex
      )
    );
  };

  const moveExercise = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    setExercises((prev) => {
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  };

  const removeExercise = (id: string) => {
    setExercises((prev) => prev.filter((ex) => ex.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Give this template a name.");
      return;
    }

    const cleanedExercises: TemplateExercise[] = exercises
      .map((ex) => {
        const trimmedExName = ex.name.trim();
        if (!trimmedExName) return null;
        const trimmedNotes = ex.notes?.trim();
        return {
          id: ex.id || generateId(),
          name: trimmedExName,
          mode: (ex.mode === "isometric" ? "isometric" : "reps") as ExerciseMode,
          targetSets: clampTargetSets(ex.targetSets),
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        };
      })
      .filter((ex): ex is TemplateExercise => ex !== null);

    if (cleanedExercises.length === 0) {
      setFormError("Add at least one exercise.");
      return;
    }

    const now = new Date().toISOString();
    const existing = editingTemplateId
      ? templates.find((t) => t.id === editingTemplateId)
      : undefined;
    const trimmedDescription = description.trim();

    const saved: WorkoutTemplate = {
      id: existing?.id ?? generateId(),
      name: trimmedName,
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      exercises: cleanedExercises,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...(existing?.lastUsedAt ? { lastUsedAt: existing.lastUsedAt } : {}),
    };

    onSave(saved);
    resetForm();
  };

  const handleDuplicate = (template: WorkoutTemplate) => {
    setConfirmDeleteId(null);
    onSave(duplicateTemplate(template));
  };

  const totalTemplates = templates.length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-semibold text-[var(--ink-primary)]">
            <LayoutTemplate className="h-5 w-5 text-sky-400" />
            <span>Workout Templates</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            {totalTemplates === 0
              ? "Save repeatable strength plans and launch them in one tap."
              : `${totalTemplates} ${totalTemplates === 1 ? "template" : "templates"} ready to launch`}
          </p>
        </div>

        {!isFormOpen && (
          <button
            type="button"
            onClick={() => openCreateForm()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>New</span>
          </button>
        )}
      </div>

      {/* Inline Create / Edit Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--line-strong)] bg-[var(--bg-surface)] p-4 shadow-lg shadow-[#05070b]/40"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              {editingTemplateId ? "Edit Template" : "Create Template"}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              aria-label="Close template form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Name & Description */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Template Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. Push Day, Upper Power, Fight Conditioning"
                autoFocus
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/60"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Description <span className="opacity-70">(optional)</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Focus, split notes, or reminders"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/60"
              />
            </div>
          </div>

          {/* Quick-add exercise chips */}
          {uniqueCustomExercises.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Quick Add
              </p>
              <div className="flex flex-wrap gap-1.5">
                {uniqueCustomExercises.map((exName) => {
                  const isIso = isometricKeySet.has(normalizeExerciseKey(exName));
                  const isAdded = addedExerciseKeys.has(normalizeExerciseKey(exName));
                  return (
                    <button
                      key={exName}
                      type="button"
                      onClick={() => addExercise(exName, isIso ? "isometric" : "reps")}
                      className={[
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-95",
                        isAdded
                          ? isIso
                            ? "border-amber-500/40 bg-amber-500/20 text-amber-200"
                            : "border-sky-500/40 bg-sky-500/20 text-sky-200"
                          : isIso
                          ? "border-amber-500/25 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                          : "border-[var(--line-strong)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-200",
                      ].join(" ")}
                    >
                      {isAdded ? (
                        <Check className="h-3 w-3" />
                      ) : isIso ? (
                        <Timer className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3 w-3 text-[var(--ink-muted)]" />
                      )}
                      <span>{exName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom exercise input + mode toggle */}
          <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              Add Exercise
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
                placeholder="Exercise name (e.g. Weighted Dips, Plank)"
                className="flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-sky-500/60"
              />
              <button
                type="button"
                onClick={handleAddCustom}
                disabled={!customInput.trim()}
                className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                title="Add exercise"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] text-[var(--ink-muted)]">Mode:</span>
              <button
                type="button"
                onClick={() => setCustomMode("reps")}
                className={[
                  "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition",
                  customMode === "reps"
                    ? "border-sky-500/40 bg-sky-500/20 text-sky-300"
                    : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]",
                ].join(" ")}
              >
                <Repeat className="h-3 w-3" />
                <span>Reps</span>
              </button>
              <button
                type="button"
                onClick={() => setCustomMode("isometric")}
                className={[
                  "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition",
                  customMode === "isometric"
                    ? "border-amber-500/40 bg-amber-500/20 text-amber-300"
                    : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]",
                ].join(" ")}
              >
                <Timer className="h-3 w-3" />
                <span>Isometric</span>
              </button>
            </div>
          </div>

          {/* Exercise rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Exercises ({exercises.length})
              </p>
              {exercises.length > 0 && (
                <p className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                  {exercises.reduce((sum, ex) => sum + ex.targetSets, 0)} total sets
                </p>
              )}
            </div>

            {exercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--bg-elevated)]/30 px-4 py-6 text-center text-xs text-[var(--ink-muted)]">
                Tap a quick-add chip or type an exercise above to start building your template.
              </div>
            ) : (
              <div className="space-y-2.5">
                {exercises.map((ex, idx) => {
                  const isIso = ex.mode === "isometric";
                  return (
                    <div
                      key={ex.id}
                      className={[
                        "space-y-2.5 rounded-2xl border p-3 transition",
                        isIso
                          ? "border-amber-500/30 bg-[var(--bg-elevated)]/90"
                          : "border-[var(--line-subtle)] bg-[var(--bg-elevated)]/80",
                      ].join(" ")}
                    >
                      {/* Row top: index + name + reorder + delete */}
                      <div className="flex items-center gap-2">
                        <span
                          className={[
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums",
                            isIso
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-sky-500/15 text-sky-300",
                          ].join(" ")}
                        >
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={ex.name}
                          onChange={(e) =>
                            updateExercise(ex.id, { name: e.target.value })
                          }
                          placeholder="Exercise name"
                          className={[
                            "min-w-0 flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none",
                            isIso
                              ? "focus:border-amber-500/60"
                              : "focus:border-sky-500/60",
                          ].join(" ")}
                        />
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveExercise(idx, -1)}
                            disabled={idx === 0}
                            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-25"
                            title="Move up"
                            aria-label="Move exercise up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveExercise(idx, 1)}
                            disabled={idx === exercises.length - 1}
                            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-25"
                            title="Move down"
                            aria-label="Move exercise down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeExercise(ex.id)}
                            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-red-500/10 hover:text-red-400"
                            title="Remove exercise"
                            aria-label="Remove exercise"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Row middle: mode toggle + target sets stepper */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => updateExercise(ex.id, { mode: "reps" })}
                            className={[
                              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                              !isIso
                                ? "bg-sky-500 font-semibold text-[var(--accent-ink)]"
                                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                            ].join(" ")}
                          >
                            <Repeat className="h-3 w-3" />
                            <span>Reps</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(ex.id, { mode: "isometric" })
                            }
                            className={[
                              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                              isIso
                                ? "bg-amber-500 font-semibold text-[#1a1204]"
                                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                            ].join(" ")}
                          >
                            <Timer className="h-3 w-3" />
                            <span>Isometric</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                            Sets
                          </span>
                          <div className="inline-flex items-center rounded-xl border border-[var(--line-strong)] bg-[var(--bg-surface)] p-0.5">
                            <button
                              type="button"
                              onClick={() => stepSets(ex.id, -1)}
                              disabled={ex.targetSets <= MIN_TARGET_SETS}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="Decrease target sets"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-8 text-center text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                              {ex.targetSets}
                            </span>
                            <button
                              type="button"
                              onClick={() => stepSets(ex.id, 1)}
                              disabled={ex.targetSets >= MAX_TARGET_SETS}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="Increase target sets"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Row bottom: optional notes */}
                      <input
                        type="text"
                        value={ex.notes ?? ""}
                        onChange={(e) =>
                          updateExercise(ex.id, { notes: e.target.value })
                        }
                        placeholder="Optional notes (e.g. pause at bottom, weighted)"
                        className="w-full rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-surface)]/80 px-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--line-strong)]"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {formError && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          )}

          {/* Save / Cancel */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
            >
              <Check className="h-4 w-4" />
              <span>{editingTemplateId ? "Save Changes" : "Save Template"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {!isFormOpen && templates.length === 0 && (
        <div className="rounded-2xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-5 py-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
            <Dumbbell className="h-6 w-6" />
          </div>
          <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">
            No workout templates yet
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[var(--ink-secondary)]">
            Build your go-to strength sessions once—like Push, Pull, Legs, or
            Fight Conditioning—and launch them straight into today&apos;s log.
          </p>

          <button
            type="button"
            onClick={() => openCreateForm()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>Create First Template</span>
          </button>

          <div className="mt-5 border-t border-[var(--line-subtle)] pt-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              Start from a preset
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => openCreateForm(preset)}
                  className="rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-200 active:scale-95"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Templates List */}
      {templates.length > 0 && (
        <div className="grid gap-3">
          {templates.map((template) => {
            const exerciseCount = template.exercises.length;
            const totalSets = template.exercises.reduce(
              (sum, ex) => sum + clampTargetSets(ex.targetSets),
              0
            );
            const isConfirmingDelete = confirmDeleteId === template.id;

            return (
              <div
                key={template.id}
                className="space-y-3 rounded-2xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--line-strong)]"
              >
                {/* Card top */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display truncate text-base font-semibold text-[var(--ink-primary)]">
                      {template.name}
                    </h3>
                    {template.description && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-[var(--ink-secondary)]">
                        {template.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center rounded-lg bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                      {exerciseCount} {exerciseCount === 1 ? "exercise" : "exercises"} · {totalSets}{" "}
                      {totalSets === 1 ? "set" : "sets"}
                    </span>
                    <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
                      {formatLastUsed(template.lastUsedAt)}
                    </p>
                  </div>
                </div>

                {/* Exercise preview pills */}
                {exerciseCount > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {template.exercises.map((ex) => {
                      const isIso = ex.mode === "isometric";
                      return (
                        <span
                          key={ex.id}
                          className={[
                            "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium",
                            isIso
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                              : "border-sky-500/25 bg-sky-500/10 text-sky-300",
                          ].join(" ")}
                          title={ex.notes || undefined}
                        >
                          {isIso && <Timer className="h-3 w-3 shrink-0" />}
                          <span className="max-w-[160px] truncate">{ex.name}</span>
                          <span
                            className={
                              isIso ? "text-amber-400/75" : "text-sky-400/75"
                            }
                          >
                            {clampTargetSets(ex.targetSets)}×
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-subtle)] pt-3">
                  <button
                    type="button"
                    onClick={() => onLaunchTemplate(template)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-95"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Start Today</span>
                  </button>

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-red-300">Delete?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(template.id);
                          setConfirmDeleteId(null);
                          if (editingTemplateId === template.id) {
                            resetForm();
                          }
                        }}
                        className="rounded-lg bg-red-500 px-2.5 py-1.5 text-xs font-semibold text-[#eef1f6] transition hover:bg-red-400 active:scale-95"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(template)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                        title="Edit template"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(template)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                        title="Duplicate template"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(template.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] transition hover:bg-red-500/15 hover:text-red-400"
                        title="Delete template"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
