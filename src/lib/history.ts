import type {
  TrainingSession,
  ExerciseMode,
  StrengthExercise,
} from "./types";
import { bestEpley1RM, totalVolume } from "./formulas";
import { formatShortDate } from "./calendar";
import { isSameExercise, normalizeExerciseKey } from "./exercises";

export interface PreviousSetData {
  setNumber: number;
  weightKg: number;
  reps?: number;
  timeSeconds?: number;
}

export interface PreviousExerciseHistory {
  sessionId: string;
  date: string;
  formattedDate: string;
  mode?: ExerciseMode;
  sets: PreviousSetData[];
  best1RM: number;
  totalVolume: number;
  totalTimeSeconds?: number;
}

export function formatPrevSet(
  set?: { weightKg: number; reps?: number; timeSeconds?: number } | null,
  mode: ExerciseMode = "reps"
): string {
  if (!set) return "—";

  if (mode === "isometric") {
    const time = set.timeSeconds ?? 0;
    if (time <= 0 && set.weightKg <= 0) return "—";
    if (set.weightKg === 0) return `${time}s`;
    return `${set.weightKg}kg × ${time}s`;
  }

  const reps = set.reps ?? 0;
  if (set.weightKg === 0 && reps > 0) return `BW × ${reps}`;
  if (set.weightKg > 0 && reps === 0) return `${set.weightKg}kg`;
  if (set.weightKg === 0 && reps === 0) return "—";
  return `${set.weightKg}kg × ${reps}`;
}

function hasValidSetData(ex: StrengthExercise): boolean {
  if (!ex.sets || ex.sets.length === 0) return false;
  const isIsometric = ex.mode === "isometric";
  return ex.sets.some((st) =>
    isIsometric
      ? st.weightKg > 0 || (st.timeSeconds ?? 0) > 0
      : st.weightKg > 0 || (st.reps ?? 0) > 0
  );
}

function buildHistoryEntry(
  session: TrainingSession,
  matchingEx: StrengthExercise
): PreviousExerciseHistory | null {
  if (!matchingEx.sets || !matchingEx.sets.length) return null;

  const isIsometric = matchingEx.mode === "isometric";
  const validSets = matchingEx.sets.filter((s) =>
    isIsometric
      ? s.weightKg > 0 || (s.timeSeconds ?? 0) > 0
      : s.weightKg > 0 || (s.reps ?? 0) > 0
  );
  if (!validSets.length) return null;

  const sets: PreviousSetData[] = validSets.map((s, idx) => ({
    setNumber: idx + 1,
    weightKg: s.weightKg,
    reps: s.reps,
    timeSeconds: s.timeSeconds,
  }));

  let formattedDate = session.date;
  try {
    formattedDate = formatShortDate(session.date);
  } catch {
    // fallback to raw date
  }

  const totalTimeSeconds = isIsometric
    ? validSets.reduce((sum, s) => sum + (s.timeSeconds ?? 0), 0)
    : undefined;

  return {
    sessionId: session.id,
    date: session.date,
    formattedDate,
    mode: matchingEx.mode ?? "reps",
    sets,
    best1RM: isIsometric ? 0 : bestEpley1RM(validSets),
    totalVolume: totalVolume(validSets),
    totalTimeSeconds,
  };
}

/**
 * Finds the most recent previous performance of an exercise across past sessions.
 */
export function getLastExercisePerformance(
  exerciseName: string,
  sessions: TrainingSession[] = [],
  currentDate?: string,
  excludeSessionId?: string
): PreviousExerciseHistory | null {
  if (!normalizeExerciseKey(exerciseName) || !sessions.length) return null;

  // Filter only strength sessions that contain this exercise with valid sets
  const eligible = sessions.filter((s) => {
    if (s.type !== "strength" || !s.strength?.exercises) return false;
    if (excludeSessionId && s.id === excludeSessionId) return false;
    return s.strength.exercises.some(
      (ex) => isSameExercise(ex.name, exerciseName) && hasValidSetData(ex)
    );
  });

  if (!eligible.length) return null;

  // Prioritize sessions strictly before currentDate if currentDate is given
  const beforeDate = currentDate
    ? eligible.filter((s) => s.date < currentDate)
    : [];

  const pool = beforeDate.length > 0 ? beforeDate : eligible;

  // Sort descending: newest date first, then newest createdAt
  const sorted = [...pool].sort((a, b) => {
    const dComp = b.date.localeCompare(a.date);
    if (dComp !== 0) return dComp;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });

  const lastSession = sorted[0];
  if (!lastSession || !lastSession.strength) return null;

  const matchingEx = lastSession.strength.exercises.find(
    (ex) => isSameExercise(ex.name, exerciseName) && hasValidSetData(ex)
  );
  if (!matchingEx) return null;

  return buildHistoryEntry(lastSession, matchingEx);
}

/**
 * Returns ALL matching strength session performances for an exercise,
 * sorted ascending by date (then createdAt).
 */
export function getExerciseHistorySeries(
  exerciseName: string,
  sessions: TrainingSession[] = [],
  beforeDate?: string
): PreviousExerciseHistory[] {
  if (!normalizeExerciseKey(exerciseName) || !sessions.length) return [];

  const eligible = sessions.filter((s) => {
    if (s.type !== "strength" || !s.strength?.exercises) return false;
    if (beforeDate && s.date >= beforeDate) return false;
    return s.strength.exercises.some(
      (ex) => isSameExercise(ex.name, exerciseName) && hasValidSetData(ex)
    );
  });

  const sorted = [...eligible].sort((a, b) => {
    const dComp = a.date.localeCompare(b.date);
    if (dComp !== 0) return dComp;
    return (a.createdAt || "").localeCompare(b.createdAt || "");
  });

  const series: PreviousExerciseHistory[] = [];
  for (const session of sorted) {
    const matchingEx = session.strength?.exercises.find(
      (ex) => isSameExercise(ex.name, exerciseName) && hasValidSetData(ex)
    );
    if (!matchingEx) continue;
    const entry = buildHistoryEntry(session, matchingEx);
    if (entry) series.push(entry);
  }

  return series;
}
