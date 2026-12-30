import type {
  ExerciseMode,
  ExerciseSet,
  StrengthExercise,
  StrengthSessionData,
  TemplateExercise,
  WorkoutTemplate,
} from "@/lib/types";
import { generateId } from "@/lib/formulas";
import {
  dedupeExerciseNames,
  isSameExercise,
  normalizeExerciseKey,
} from "@/lib/exercises";

export const MIN_TARGET_SETS = 1;
export const MAX_TARGET_SETS = 12;

export function clampTargetSets(value: number): number {
  if (!Number.isFinite(value)) return 3;
  return Math.min(MAX_TARGET_SETS, Math.max(MIN_TARGET_SETS, Math.round(value)));
}

function resolveCanonicalExerciseName(
  rawName: string,
  canonicalCustomExercises?: string[]
): string {
  const trimmed = rawName.trim();
  if (!trimmed || !canonicalCustomExercises?.length) return trimmed;
  const deduped = dedupeExerciseNames(canonicalCustomExercises);
  const match = deduped.find((candidate) => isSameExercise(candidate, trimmed));
  return match ?? trimmed;
}

/**
 * Turns a WorkoutTemplate into fresh StrengthSessionData ready for logging.
 * Generates new IDs for every exercise and set row, clamps targetSets to 1–12,
 * preserves exercise mode ("reps" | "isometric"), and optionally resolves
 * canonical exercise names case-insensitively.
 */
export function instantiateTemplate(
  template: WorkoutTemplate,
  canonicalCustomExercises?: string[]
): StrengthSessionData {
  const exercises: StrengthExercise[] = [];

  for (const ex of template.exercises) {
    const name = resolveCanonicalExerciseName(ex.name, canonicalCustomExercises);
    if (!name) continue;
    const mode: ExerciseMode = ex.mode === "isometric" ? "isometric" : "reps";
    const setCount = clampTargetSets(ex.targetSets);

    const sets: ExerciseSet[] = Array.from({ length: setCount }, () =>
      mode === "isometric"
        ? { id: generateId(), weightKg: 0, timeSeconds: 0 }
        : { id: generateId(), weightKg: 0, reps: 0 }
    );

    exercises.push({
      id: generateId(),
      name,
      mode,
      sets,
    });
  }

  return { exercises };
}

/**
 * Creates a reusable WorkoutTemplate from a logged StrengthSessionData.
 * Deduplicates exercises case-insensitively while preserving original order,
 * preserves mode, and sets targetSets to Math.max(1, ex.sets.length).
 */
export function createTemplateFromSession(
  name: string,
  data: StrengthSessionData,
  description?: string
): WorkoutTemplate {
  const now = new Date().toISOString();
  const trimmedName = name.trim() || "Untitled Template";
  const trimmedDescription = description?.trim();

  const seenKeys = new Set<string>();
  const exercises: TemplateExercise[] = [];

  for (const ex of data.exercises) {
    const trimmedExName = ex.name.trim();
    if (!trimmedExName) continue;
    const key = normalizeExerciseKey(trimmedExName);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    exercises.push({
      id: generateId(),
      name: trimmedExName,
      mode: ex.mode === "isometric" ? "isometric" : "reps",
      targetSets: Math.max(1, ex.sets.length),
    });
  }

  return {
    id: generateId(),
    name: trimmedName,
    ...(trimmedDescription ? { description: trimmedDescription } : {}),
    exercises,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Clones a WorkoutTemplate with a fresh template ID, fresh exercise IDs,
 * updated timestamps, and "(Copy)" appended to its name.
 */
export function duplicateTemplate(template: WorkoutTemplate): WorkoutTemplate {
  const now = new Date().toISOString();
  const baseName = template.name.trim() || "Untitled Template";
  const trimmedDescription = template.description?.trim();

  return {
    id: generateId(),
    name: `${baseName} (Copy)`,
    ...(trimmedDescription ? { description: trimmedDescription } : {}),
    exercises: template.exercises.map((ex) => {
      const trimmedNotes = ex.notes?.trim();
      return {
        id: generateId(),
        name: ex.name.trim(),
        mode: ex.mode === "isometric" ? "isometric" : "reps",
        targetSets: clampTargetSets(ex.targetSets),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      };
    }),
    createdAt: now,
    updatedAt: now,
  };
}
