import type { ExerciseMode, TrainingSession } from "./types";
import { epley1RM, formatDurationSeconds } from "./formulas";
import { isSameExercise, normalizeExerciseKey } from "./exercises";
import {
  getLastExercisePerformance,
  getExerciseHistorySeries,
  type PreviousExerciseHistory,
} from "./history";

export type MovementPattern =
  | "horizontal_push"
  | "vertical_push"
  | "horizontal_pull"
  | "vertical_pull"
  | "knee_dominant"
  | "hip_hinge"
  | "core_iso"
  | "grip_iso";

export type PredictionPhase =
  | "fresh"
  | "prime"
  | "recovery"
  | "maintenance"
  | "mild_detrain"
  | "extended_break"
  | "new";

export type AiProvider = "gemini" | "deepseek";

export interface AiStatus {
  configured: boolean;
  provider: AiProvider | null;
}

export interface RelatedCarryoverNote {
  exerciseName: string;
  changePct: number; // e.g. +4.2
  carryoverPct: number; // e.g. +1.8
  daysAgo: number;
}

export interface ExercisePrediction {
  exerciseName: string;
  mode: ExerciseMode;
  hasHistory: boolean;
  daysSinceLast: number | null;
  lastDate: string | null;
  phase: PredictionPhase;
  headline: string; // e.g. "102.5kg × 5" or "BW × 8" or "50s hold"
  suggestedWeightKg: number;
  suggestedReps?: number;
  suggestedTimeSeconds?: number;
  baseline1RM?: number;
  projected1RM?: number;
  adjustmentPct: number; // combined time-gap + carryover %
  carryoverNotes: RelatedCarryoverNote[];
  reason: string; // concise human-readable explanation
  source: "local" | "ai";
  aiProvider?: AiProvider;
}

export interface RelatedHistorySummaryItem {
  exerciseName: string;
  pattern: MovementPattern;
  weight: number; // 0.50 primary overlap, 0.25 secondary overlap
  changePct: number;
  sessions: {
    date: string;
    mode: ExerciseMode;
    bestSet: string;
    score: number;
  }[];
}

interface PatternRule {
  keywords: string[];
  primary: MovementPattern[];
  secondary: MovementPattern[];
}

/**
 * Movement-pattern & muscle-group relationship map covering common strength
 * and calisthenics exercises. Matched against normalized names with fuzzy
 * keyword matching so variations like "Weighted Dips", "Incline DB Bench",
 * "benchpress", "RDL", "Weighted Pull-Ups", "Wall Sit", etc. resolve cleanly.
 */
const PATTERN_RULES: PatternRule[] = [
  {
    keywords: [
      "bench press",
      "benchpress",
      "db bench",
      "incline bench",
      "incline press",
      "decline bench",
      "chest press",
      "floor press",
      "push-up",
      "pushup",
      "push up",
      "pec deck",
      "chest fly",
      "dumbbell fly",
      "cable fly",
    ],
    primary: ["horizontal_push"],
    secondary: [],
  },
  {
    keywords: ["dips", "dip"],
    primary: ["horizontal_push"],
    secondary: ["vertical_push"],
  },
  {
    keywords: [
      "overhead press",
      "ohp",
      "military press",
      "shoulder press",
      "arnold press",
      "pike push-up",
      "pike pushup",
      "pike push up",
      "handstand push-up",
      "hspu",
      "push press",
      "landmine press",
    ],
    primary: ["vertical_push"],
    secondary: ["horizontal_push"],
  },
  {
    // Lower carryover weight for isolation shoulder raises
    keywords: ["lateral raise", "side raise", "rear delt raise", "front raise"],
    primary: [],
    secondary: ["vertical_push"],
  },
  {
    keywords: [
      "barbell row",
      "bent over row",
      "bent-over row",
      "pendlay row",
      "dumbbell row",
      "db row",
      "cable row",
      "seated row",
      "chest supported row",
      "chest-supported row",
      "t-bar row",
      "inverted row",
      "seal row",
      "face pull",
    ],
    primary: ["horizontal_pull"],
    secondary: ["vertical_pull"],
  },
  {
    keywords: [
      "pull-up",
      "pullup",
      "pull up",
      "chin-up",
      "chinup",
      "chin up",
      "lat pulldown",
      "pulldown",
      "muscle-up",
      "muscleup",
    ],
    primary: ["vertical_pull"],
    secondary: ["horizontal_pull"],
  },
  {
    keywords: [
      "dead hang",
      "towel hang",
      "bar hang",
      "active hang",
    ],
    primary: ["grip_iso"],
    secondary: ["vertical_pull"],
  },
  {
    keywords: [
      "farmer carry",
      "farmers carry",
      "farmer walk",
      "farmers walk",
      "plate pinch",
      "wrist curl",
      "grip hold",
      "suitcase carry",
    ],
    primary: ["grip_iso"],
    secondary: [],
  },
  {
    keywords: [
      "romanian deadlift",
      "rdl",
      "stiff leg deadlift",
      "stiff-leg deadlift",
      "single leg rdl",
      "deadlift",
      "trap bar",
      "hex bar",
      "hip thrust",
      "good morning",
      "leg curl",
      "hamstring curl",
      "nordic curl",
      "glute bridge",
      "kettlebell swing",
      "kb swing",
    ],
    primary: ["hip_hinge"],
    secondary: [],
  },
  {
    keywords: [
      "back squat",
      "front squat",
      "goblet squat",
      "hack squat",
      "split squat",
      "bulgarian",
      "leg press",
      "lunge",
      "step-up",
      "step up",
      "leg extension",
      "wall sit",
      "wallsit",
      "pistol squat",
      "squat",
    ],
    primary: ["knee_dominant"],
    secondary: [],
  },
  {
    keywords: [
      "side plank",
      "plank",
      "hollow hold",
      "hollow body",
      "l-sit",
      "lsit",
      "dead bug",
      "ab wheel",
      "hanging leg raise",
      "leg raise",
      "pallof press",
      "copenhagen",
    ],
    primary: ["core_iso"],
    secondary: [],
  },
];

const PRIMARY_CARRYOVER = 0.5;
const SECONDARY_CARRYOVER = 0.25;
const MAX_SINGLE_CHANGE_PCT = 10;
const MAX_TOTAL_CARRYOVER_PCT = 6;
const DEFAULT_LOOKBACK_DAYS = 45;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** Rounds weighted loads cleanly: >= 40kg to 2.5kg, < 40kg to 1.25kg. */
export function roundWeightKg(weightKg: number, hintWeightKg?: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const ref = hintWeightKg && hintWeightKg > 0 ? hintWeightKg : weightKg;
  const step = ref >= 40 ? 2.5 : 1.25;
  const rounded = roundTo(weightKg, step);
  return Math.round(Math.max(step, rounded) * 100) / 100;
}

/** Rounds isometric hold seconds to the nearest 5s (minimum 5s). */
export function roundHoldSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.max(5, Math.round(seconds / 5) * 5);
}

/** Parses YYYY-MM-DD as a UTC midnight timestamp to avoid DST drift. */
function parseDateUtc(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) {
    const fallback = Date.parse(dateStr);
    return Number.isNaN(fallback) ? 0 : fallback;
  }
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function diffDaysBetween(laterDate: string, earlierDate: string): number {
  const diffMs = parseDateUtc(laterDate) - parseDateUtc(earlierDate);
  return Math.round(diffMs / 86_400_000);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(normalizedName: string, compactName: string, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  const compactKw = kw.replace(/[\s-]+/g, "");
  // Short acronyms (<= 3 chars like "rdl", "ohp", "dip") require word boundaries
  if (compactKw.length <= 3) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:$|[^a-z0-9])`);
    return re.test(normalizedName);
  }
  if (normalizedName.includes(kw)) return true;
  // Also match collapsed spacing/hyphens (e.g. "bench press" <-> "benchpress")
  if (compactKw.length >= 5 && compactName.includes(compactKw)) return true;
  return false;
}

/**
 * Classifies an exercise name into primary and secondary movement patterns.
 */
export function classifyExercisePatterns(name: string): {
  primary: MovementPattern[];
  secondary: MovementPattern[];
} {
  const normalized = normalizeExerciseKey(name).replace(/[_/]/g, " ");
  if (!normalized) return { primary: [], secondary: [] };
  const compact = normalized.replace(/[\s-]+/g, "");

  const primarySet = new Set<MovementPattern>();
  const secondarySet = new Set<MovementPattern>();

  for (const rule of PATTERN_RULES) {
    const hit = rule.keywords.some((kw) => matchesKeyword(normalized, compact, kw));
    if (!hit) continue;
    for (const p of rule.primary) primarySet.add(p);
    for (const s of rule.secondary) secondarySet.add(s);
    // Once a strong primary match hits, still allow additional secondary matches
    // (e.g., "dead hang" -> grip_iso + vertical_pull), so keep scanning.
  }

  // Fallback shorthand for "bench" if no horizontal push hit yet
  if (
    !primarySet.has("horizontal_push") &&
    matchesKeyword(normalized, compact, "bench")
  ) {
    primarySet.add("horizontal_push");
  }
  // Fallback shorthand for "row"
  if (
    !primarySet.has("horizontal_pull") &&
    matchesKeyword(normalized, compact, "row")
  ) {
    primarySet.add("horizontal_pull");
  }

  // Remove any pattern from secondary that is already primary
  for (const p of primarySet) secondarySet.delete(p);

  return {
    primary: Array.from(primarySet),
    secondary: Array.from(secondarySet),
  };
}

/**
 * Computes carryover similarity weight between two exercise names.
 * Same primary pattern = 0.50, secondary overlap = 0.25, unrelated = 0.
 */
export function getExerciseSimilarity(
  targetName: string,
  candidateName: string
): { weight: number; pattern: MovementPattern | null } {
  if (isSameExercise(targetName, candidateName)) {
    return { weight: 0, pattern: null };
  }

  const target = classifyExercisePatterns(targetName);
  const candidate = classifyExercisePatterns(candidateName);

  if (
    target.primary.length === 0 &&
    target.secondary.length === 0
  ) {
    return { weight: 0, pattern: null };
  }

  for (const tp of target.primary) {
    if (candidate.primary.includes(tp)) {
      return { weight: PRIMARY_CARRYOVER, pattern: tp };
    }
  }
  for (const tp of target.primary) {
    if (candidate.secondary.includes(tp)) {
      return { weight: SECONDARY_CARRYOVER, pattern: tp };
    }
  }
  for (const ts of target.secondary) {
    if (candidate.primary.includes(ts) || candidate.secondary.includes(ts)) {
      return { weight: SECONDARY_CARRYOVER, pattern: ts };
    }
  }

  return { weight: 0, pattern: null };
}

interface BestSetSummary {
  weightKg: number;
  reps: number;
  timeSeconds: number;
  score: number;
  isBodyweight: boolean;
  label: string;
}

function getBestSetForEntry(
  entry: PreviousExerciseHistory,
  mode: ExerciseMode
): BestSetSummary {
  const effectiveMode = entry.mode ?? mode;
  let best: BestSetSummary = {
    weightKg: 0,
    reps: 0,
    timeSeconds: 0,
    score: 0,
    isBodyweight: true,
    label: "—",
  };

  for (const s of entry.sets) {
    const weight = Math.max(0, s.weightKg || 0);
    const reps = Math.max(0, s.reps ?? 0);
    const timeSeconds = Math.max(0, s.timeSeconds ?? 0);

    let score = 0;
    let label = "—";
    if (effectiveMode === "isometric") {
      score = weight > 0 ? weight * timeSeconds : timeSeconds;
      label =
        weight > 0
          ? `${weight}kg × ${formatDurationSeconds(timeSeconds)}`
          : formatDurationSeconds(timeSeconds);
    } else if (weight > 0) {
      score = epley1RM(weight, reps > 0 ? reps : 1);
      label = reps > 0 ? `${weight}kg × ${reps}` : `${weight}kg`;
    } else {
      score = reps;
      label = reps > 0 ? `BW × ${reps}` : "—";
    }

    if (score > best.score) {
      best = {
        weightKg: weight,
        reps,
        timeSeconds,
        score,
        isBodyweight: weight === 0,
        label,
      };
    }
  }

  return best;
}

function collectCandidateExercises(
  sessions: TrainingSession[],
  targetExerciseName: string,
  targetDate: string
): { name: string; weight: number; pattern: MovementPattern; mode: ExerciseMode }[] {
  const seen = new Map<
    string,
    { name: string; weight: number; pattern: MovementPattern; mode: ExerciseMode }
  >();

  for (const s of sessions) {
    if (s.type !== "strength" || !s.strength?.exercises) continue;
    if (s.date >= targetDate) continue;
    for (const ex of s.strength.exercises) {
      const trimmed = ex.name.trim();
      if (!trimmed) continue;
      const key = normalizeExerciseKey(trimmed);
      if (seen.has(key)) continue;
      const { weight, pattern } = getExerciseSimilarity(targetExerciseName, trimmed);
      if (weight > 0 && pattern) {
        seen.set(key, {
          name: trimmed,
          weight,
          pattern,
          mode: ex.mode ?? "reps",
        });
      }
    }
  }

  return Array.from(seen.values());
}

/**
 * Finds related exercises performed since `directLastDate` (or within the last
 * 45 days if no direct history exists) and computes capped, similarity-weighted
 * relative performance % changes.
 */
export function getRelatedExerciseDeltas(
  exerciseName: string,
  sessions: TrainingSession[] = [],
  targetDate: string,
  directLastDate?: string | null
): RelatedCarryoverNote[] {
  if (!exerciseName.trim() || !sessions.length) return [];

  const candidates = collectCandidateExercises(sessions, exerciseName, targetDate);
  if (!candidates.length) return [];

  const notes: RelatedCarryoverNote[] = [];

  for (const cand of candidates) {
    const series = getExerciseHistorySeries(cand.name, sessions, targetDate);
    if (!series.length) continue;

    // Split into sessions in the carryover window vs earlier baseline
    let inWindow: PreviousExerciseHistory[];
    let beforeWindow: PreviousExerciseHistory[];

    if (directLastDate) {
      inWindow = series.filter((e) => e.date > directLastDate && e.date < targetDate);
      beforeWindow = series.filter((e) => e.date <= directLastDate);
    } else {
      inWindow = series.filter(
        (e) =>
          e.date < targetDate &&
          diffDaysBetween(targetDate, e.date) <= DEFAULT_LOOKBACK_DAYS
      );
      beforeWindow = [];
    }

    if (!inWindow.length) continue;

    const latest = inWindow[inWindow.length - 1];
    let baseline: PreviousExerciseHistory | null = null;
    if (beforeWindow.length > 0) {
      baseline = beforeWindow[beforeWindow.length - 1];
    } else if (inWindow.length >= 2) {
      baseline = inWindow[0];
    }

    if (!baseline) continue;

    const baseBest = getBestSetForEntry(baseline, cand.mode);
    const latestBest = getBestSetForEntry(latest, cand.mode);
    if (baseBest.score <= 0 || latestBest.score <= 0) continue;
    // Avoid comparing bodyweight scores directly to weighted scores
    if (baseBest.isBodyweight !== latestBest.isBodyweight) continue;

    const rawChangePct = ((latestBest.score - baseBest.score) / baseBest.score) * 100;
    const changePct = clamp(rawChangePct, -MAX_SINGLE_CHANGE_PCT, MAX_SINGLE_CHANGE_PCT);
    if (Math.abs(changePct) < 0.3) continue;

    const carryoverPct = changePct * cand.weight;
    const daysAgo = Math.max(0, diffDaysBetween(targetDate, latest.date));

    notes.push({
      exerciseName: cand.name,
      changePct: Math.round(changePct * 10) / 10,
      carryoverPct: Math.round(carryoverPct * 10) / 10,
      daysAgo,
    });
  }

  return notes
    .sort((a, b) => Math.abs(b.carryoverPct) - Math.abs(a.carryoverPct))
    .slice(0, 4);
}

/**
 * Prepares compact related-exercise session histories for the AI Coach route.
 */
export function getRelatedHistorySummary(
  exerciseName: string,
  sessions: TrainingSession[] = [],
  targetDate: string,
  directLastDate?: string | null
): RelatedHistorySummaryItem[] {
  const candidates = collectCandidateExercises(sessions, exerciseName, targetDate);
  const deltas = getRelatedExerciseDeltas(
    exerciseName,
    sessions,
    targetDate,
    directLastDate
  );

  const deltaMap = new Map<string, number>();
  for (const d of deltas) {
    deltaMap.set(normalizeExerciseKey(d.exerciseName), d.changePct);
  }

  const results: RelatedHistorySummaryItem[] = [];
  for (const cand of candidates) {
    const key = normalizeExerciseKey(cand.name);
    const series = getExerciseHistorySeries(cand.name, sessions, targetDate);
    if (!series.length) continue;
    const recent = series.slice(-4);
    results.push({
      exerciseName: cand.name,
      pattern: cand.pattern,
      weight: cand.weight,
      changePct: deltaMap.get(key) ?? 0,
      sessions: recent.map((entry) => {
        const best = getBestSetForEntry(entry, cand.mode);
        return {
          date: entry.date,
          mode: entry.mode ?? cand.mode,
          bestSet: best.label,
          score: Math.round(best.score * 10) / 10,
        };
      }),
    });
  }

  return results
    .sort((a, b) => b.weight - a.weight || Math.abs(b.changePct) - Math.abs(a.changePct))
    .slice(0, 5);
}

/**
 * Inverted Epley formula: computes target working weight for a desired rep count
 * given a projected 1RM.
 */
export function predictWeightForTargetReps(
  projected1RM: number,
  targetReps: number,
  currentWeightHint?: number
): number {
  if (!Number.isFinite(projected1RM) || projected1RM <= 0) return 0;
  if (!Number.isFinite(targetReps) || targetReps <= 0) return 0;
  if (targetReps === 1) return roundWeightKg(projected1RM, currentWeightHint);
  const rawWeight = projected1RM / (1 + targetReps / 30);
  return roundWeightKg(rawWeight, currentWeightHint);
}

/** Formats a concise prediction headline (e.g. "102.5kg × 5", "BW × 8", "50s hold"). */
export function formatPredictionHeadline(
  mode: ExerciseMode,
  weightKg: number,
  reps?: number,
  timeSeconds?: number
): string {
  if (mode === "isometric") {
    const sec = Math.max(0, Math.round(timeSeconds ?? 0));
    if (sec <= 0) return "Log baseline hold";
    if (weightKg > 0) return `${weightKg}kg × ${formatDurationSeconds(sec)} hold`;
    return `${formatDurationSeconds(sec)} hold`;
  }

  const r = Math.max(0, Math.round(reps ?? 0));
  if (weightKg === 0 && r > 0) return `BW × ${r}`;
  if (weightKg > 0 && r > 0) return `${weightKg}kg × ${r}`;
  if (weightKg > 0) return `${weightKg}kg`;
  return "Log baseline set";
}

function getTimeGapAdjustment(daysSinceLast: number): {
  phase: PredictionPhase;
  basePct: number;
  label: string;
} {
  if (daysSinceLast <= 1) {
    return {
      phase: "fresh",
      basePct: -2.5,
      label: daysSinceLast === 0 ? "Same-day fatigue" : "1d turnaround (residual fatigue)",
    };
  }
  if (daysSinceLast <= 7) {
    // Supercompensation peak around 3–5 days (+2.2%), tapering gently at edges (+1.5%..+2.0%)
    const basePct =
      daysSinceLast === 2
        ? 1.8
        : daysSinceLast <= 5
        ? 2.2
        : 1.5;
    return {
      phase: "prime",
      basePct,
      label: `${daysSinceLast}d recovery — prime progression window`,
    };
  }
  if (daysSinceLast <= 14) {
    const basePct = daysSinceLast <= 10 ? 1.0 : 0.5;
    return {
      phase: daysSinceLast <= 10 ? "recovery" : "maintenance",
      basePct,
      label: `${daysSinceLast}d gap — solid recovery`,
    };
  }
  if (daysSinceLast <= 28) {
    // Linear -1.0% (day 15) to -3.0% (day 28)
    const t = (daysSinceLast - 15) / (28 - 15);
    const basePct = -(1.0 + t * 2.0);
    return {
      phase: "mild_detrain",
      basePct,
      label: `${daysSinceLast}d gap — slight detraining`,
    };
  }
  if (daysSinceLast <= 59) {
    // Linear -4.0% (day 29) to -6.0% (day 59)
    const t = (daysSinceLast - 29) / (59 - 29);
    const basePct = -(4.0 + t * 2.0);
    return {
      phase: "mild_detrain",
      basePct,
      label: `${daysSinceLast}d layoff — rebuild groove`,
    };
  }
  // 60+ days (~2+ months): -8.0% down to -10.0%
  const t = clamp((daysSinceLast - 60) / 60, 0, 1);
  const basePct = -(8.0 + t * 2.0);
  const months = Math.max(2, Math.round(daysSinceLast / 30));
  return {
    phase: "extended_break",
    basePct,
    label: `~${months}mo break`,
  };
}

function buildReasonText(
  gapLabel: string,
  carryoverNotes: RelatedCarryoverNote[],
  totalAdjPct: number
): string {
  if (!carryoverNotes.length) {
    const sign = totalAdjPct > 0 ? "+" : "";
    return `${gapLabel} (${sign}${totalAdjPct.toFixed(1)}%)`;
  }

  const top = carryoverNotes[0];
  const topSign = top.changePct > 0 ? "+" : "";
  const verb =
    totalAdjPct >= -0.5 && top.changePct > 0
      ? "supported by"
      : top.changePct > 0
      ? "offset by"
      : "tempered by";

  if (carryoverNotes.length === 1) {
    return `${gapLabel}, ${verb} ${top.exerciseName} (${topSign}${top.changePct.toFixed(1)}%)`;
  }

  const second = carryoverNotes[1];
  const secSign = second.changePct > 0 ? "+" : "";
  return `${gapLabel}, ${verb} ${top.exerciseName} (${topSign}${top.changePct.toFixed(1)}%) & ${second.exerciseName} (${secSign}${second.changePct.toFixed(1)}%)`;
}

/**
 * Generates a time-aware and similar-exercise carryover target prediction
 * calibrated for athletes training near/to failure on every working set.
 */
export function predictExerciseTarget(
  exerciseName: string,
  mode: ExerciseMode,
  sessions: TrainingSession[] = [],
  targetDate: string
): ExercisePrediction {
  const cleanName = exerciseName.trim();

  // Only look at sessions strictly before targetDate to avoid leaking future data
  const priorSessions = sessions.filter((s) => s.date < targetDate);
  const lastPerf = cleanName
    ? getLastExercisePerformance(cleanName, priorSessions, targetDate)
    : null;

  const validLastPerf =
    lastPerf && lastPerf.date < targetDate ? lastPerf : null;

  if (!validLastPerf) {
    const carryoverNotes = cleanName
      ? getRelatedExerciseDeltas(cleanName, priorSessions, targetDate, null)
      : [];
    const avgRelatedChange = carryoverNotes.length
      ? carryoverNotes.reduce((sum, n) => sum + n.changePct, 0) /
        carryoverNotes.length
      : 0;
    const reason = carryoverNotes.length
      ? `No history yet — related lifts trended ${avgRelatedChange > 0 ? "+" : ""}${avgRelatedChange.toFixed(1)}% recently. Log a baseline set.`
      : "No previous history yet. Log a baseline set to get predicted targets.";

    return {
      exerciseName: cleanName,
      mode,
      hasHistory: false,
      daysSinceLast: null,
      lastDate: null,
      phase: "new",
      headline:
        mode === "isometric" ? "Baseline hold (30s)" : "Log baseline set",
      suggestedWeightKg: 0,
      suggestedReps: mode === "reps" ? 8 : undefined,
      suggestedTimeSeconds: mode === "isometric" ? 30 : undefined,
      adjustmentPct: 0,
      carryoverNotes,
      reason,
      source: "local",
    };
  }

  const daysSinceLast = Math.max(0, diffDaysBetween(targetDate, validLastPerf.date));
  const bestSet = getBestSetForEntry(validLastPerf, mode);
  const carryoverNotes = getRelatedExerciseDeltas(
    cleanName,
    priorSessions,
    targetDate,
    validLastPerf.date
  );

  const rawCarryoverSum = carryoverNotes.reduce((sum, n) => sum + n.carryoverPct, 0);
  const totalCarryoverPct = clamp(
    rawCarryoverSum,
    -MAX_TOTAL_CARRYOVER_PCT,
    MAX_TOTAL_CARRYOVER_PCT
  );

  const gap = getTimeGapAdjustment(daysSinceLast);
  const adjustmentPct =
    Math.round(clamp(gap.basePct + totalCarryoverPct, -12, 8) * 10) / 10;

  let suggestedWeightKg = bestSet.weightKg;
  let suggestedReps: number | undefined;
  let suggestedTimeSeconds: number | undefined;
  let baseline1RM: number | undefined;
  let projected1RM: number | undefined;

  if (mode === "isometric") {
    const baseSec = Math.max(5, bestSet.timeSeconds || 30);
    const rawSec = baseSec * (1 + adjustmentPct / 100);
    let targetSec = roundHoldSeconds(rawSec);
    if (adjustmentPct >= 1.0 && targetSec <= baseSec) {
      targetSec = roundHoldSeconds(baseSec + 5);
    } else if (adjustmentPct <= -2.0 && targetSec >= baseSec) {
      targetSec = Math.max(5, roundHoldSeconds(baseSec - 5));
    }
    suggestedWeightKg = bestSet.weightKg;
    suggestedTimeSeconds = targetSec;
  } else if (bestSet.isBodyweight) {
    const baseReps = Math.max(1, bestSet.reps || 1);
    const rawReps = baseReps * (1 + adjustmentPct / 100);
    let targetReps = Math.max(1, Math.round(rawReps));
    if (adjustmentPct >= 1.0 && targetReps <= baseReps) {
      targetReps = baseReps + 1;
    } else if (adjustmentPct <= -2.0 && targetReps >= baseReps) {
      targetReps = Math.max(1, baseReps - 1);
    }
    suggestedWeightKg = 0;
    suggestedReps = targetReps;
  } else {
    const baseWeight = bestSet.weightKg;
    const baseReps = Math.max(1, bestSet.reps || 5);
    baseline1RM = Math.round(epley1RM(baseWeight, baseReps) * 10) / 10;
    projected1RM =
      Math.round(baseline1RM * (1 + adjustmentPct / 100) * 10) / 10;

    if (adjustmentPct >= 1.2) {
      // Double progression: prefer a clean weight bump if it stays close to projected 1RM,
      // otherwise add +1 rep at the current load.
      const step = baseWeight >= 40 ? 2.5 : 1.25;
      const bumpedWeight = Math.round((baseWeight + step) * 100) / 100;
      const bumped1RM = epley1RM(bumpedWeight, baseReps);

      if (bumped1RM <= projected1RM * 1.018 && baseReps >= 4) {
        suggestedWeightKg = bumpedWeight;
        suggestedReps = baseReps;
      } else {
        suggestedWeightKg = baseWeight;
        suggestedReps = baseReps + 1;
      }
    } else if (adjustmentPct >= -0.8) {
      // Maintenance / slight recovery: match previous best or add +1 rep if positive edge
      suggestedWeightKg = baseWeight;
      suggestedReps = adjustmentPct >= 0.7 && baseReps >= 6 ? baseReps + 1 : baseReps;
    } else {
      // Fatigue or detraining: scale working weight cleanly from projected 1RM
      const computedWeight = predictWeightForTargetReps(
        projected1RM,
        baseReps,
        baseWeight
      );
      suggestedWeightKg = computedWeight;
      suggestedReps = baseReps;
      if (computedWeight >= baseWeight && adjustmentPct <= -2.0) {
        suggestedReps = Math.max(1, baseReps - 1);
      }
    }
  }

  const headline = formatPredictionHeadline(
    mode,
    suggestedWeightKg,
    suggestedReps,
    suggestedTimeSeconds
  );
  const reason = buildReasonText(gap.label, carryoverNotes, adjustmentPct);

  return {
    exerciseName: cleanName,
    mode,
    hasHistory: true,
    daysSinceLast,
    lastDate: validLastPerf.date,
    phase: gap.phase,
    headline,
    suggestedWeightKg,
    suggestedReps,
    suggestedTimeSeconds,
    baseline1RM,
    projected1RM,
    adjustmentPct,
    carryoverNotes,
    reason,
    source: "local",
  };
}
