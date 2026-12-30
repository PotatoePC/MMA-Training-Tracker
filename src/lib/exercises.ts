import type { StrengthExercise } from "./types";

/** Normalizes an exercise name for case-insensitive matching. */
export function normalizeExerciseKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Case-insensitive and whitespace-trimmed exercise name comparison. */
export function isSameExercise(a: string, b: string): boolean {
  const keyA = normalizeExerciseKey(a);
  const keyB = normalizeExerciseKey(b);
  return keyA.length > 0 && keyA === keyB;
}

/** Picks the better-cased display label when merging two equivalent names. */
export function pickPreferredExerciseLabel(existing: string, candidate: string): string {
  const a = existing.trim();
  const b = candidate.trim();
  if (!a) return b;
  if (!b) return a;
  // Prefer a label that starts with an uppercase letter over an all-lowercase one
  const aHasUpper = /[A-Z]/.test(a);
  const bHasUpper = /[A-Z]/.test(b);
  if (!aHasUpper && bHasUpper) return b;
  return a;
}

/**
 * Deduplicates exercise names case-insensitively and sorts them alphabetically
 * regardless of capitalization.
 */
export function dedupeExerciseNames(names: string[]): string[] {
  const map = new Map<string, string>();
  for (const raw of names) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeExerciseKey(trimmed);
    const prev = map.get(key);
    map.set(key, prev ? pickPreferredExerciseLabel(prev, trimmed) : trimmed);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

/**
 * Syncs customExercises and isometricExercises lists with newly saved/updated
 * exercises in a case-insensitive manner.
 */
export function syncExercisePreferences(
  currentCustom: string[],
  currentIso: string[],
  exercises: StrengthExercise[]
): {
  customExercises: string[];
  isometricExercises: string[];
  changed: boolean;
} {
  const customMap = new Map<string, string>();
  for (const raw of currentCustom) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeExerciseKey(trimmed);
    const prev = customMap.get(key);
    customMap.set(key, prev ? pickPreferredExerciseLabel(prev, trimmed) : trimmed);
  }

  const isoMap = new Map<string, string>();
  for (const raw of currentIso) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeExerciseKey(trimmed);
    const prev = isoMap.get(key);
    isoMap.set(key, prev ? pickPreferredExerciseLabel(prev, trimmed) : trimmed);
  }

  for (const ex of exercises) {
    const trimmed = ex.name.trim();
    if (!trimmed) continue;
    const key = normalizeExerciseKey(trimmed);

    const prevCustom = customMap.get(key);
    const preferred = prevCustom
      ? pickPreferredExerciseLabel(prevCustom, trimmed)
      : trimmed;
    customMap.set(key, preferred);

    if (ex.mode === "isometric") {
      isoMap.set(key, preferred);
    } else if (ex.mode === "reps") {
      isoMap.delete(key);
    }
  }

  const nextCustom = Array.from(customMap.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
  const nextIso = Array.from(isoMap.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );

  const changed =
    nextCustom.length !== currentCustom.length ||
    nextIso.length !== currentIso.length ||
    nextCustom.some((v, i) => v !== currentCustom[i]) ||
    nextIso.some((v, i) => v !== currentIso[i]);

  return {
    customExercises: nextCustom,
    isometricExercises: nextIso,
    changed,
  };
}
