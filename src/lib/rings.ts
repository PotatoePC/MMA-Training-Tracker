import {
  eachDayOfInterval,
  endOfWeek,
  format,
  startOfWeek,
  subDays,
} from "date-fns";
import type {
  RingConfig,
  RingMetricId,
  TrainingSession,
  UserProfile,
} from "./types";
import { toDateKey } from "./calendar";
import { totalVolume } from "./formulas";

export interface RingMetricMeta {
  id: RingMetricId;
  label: string;
  shortLabel: string;
  unit: string;
  defaultTarget: number;
  step: number;
  min: number;
  max: number;
  description: string;
}

export interface RingColorSpec {
  name: "outer" | "middle" | "inner";
  primary: string;
  start: string;
  end: string;
  track: string;
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  value: number;
}

export interface ComputedRing {
  slot: 0 | 1 | 2;
  metric: RingMetricId;
  meta: RingMetricMeta;
  color: RingColorSpec;
  current: number;
  target: number;
  progress: number;
  formattedCurrent: string;
  formattedTarget: string;
}

export const RING_METRIC_META: Record<RingMetricId, RingMetricMeta> = {
  weekly_sessions: {
    id: "weekly_sessions",
    label: "Weekly Sessions",
    shortLabel: "Sessions",
    unit: "sessions",
    defaultTarget: 5,
    step: 1,
    min: 1,
    max: 21,
    description: "Total workouts logged across every discipline.",
  },
  strength_sets: {
    id: "strength_sets",
    label: "Strength Sets",
    shortLabel: "Sets",
    unit: "sets",
    defaultTarget: 40,
    step: 5,
    min: 5,
    max: 200,
    description: "Completed lifting and isometric sets.",
  },
  cardio_km: {
    id: "cardio_km",
    label: "Cardio Distance",
    shortLabel: "Distance",
    unit: "km",
    defaultTarget: 15,
    step: 1,
    min: 1,
    max: 200,
    description: "Running and cardio kilometers logged.",
  },
  cardio_minutes: {
    id: "cardio_minutes",
    label: "Cardio Minutes",
    shortLabel: "Cardio",
    unit: "min",
    defaultTarget: 120,
    step: 15,
    min: 15,
    max: 1000,
    description: "Total conditioning and cardio duration.",
  },
  combat_sessions: {
    id: "combat_sessions",
    label: "Combat Sessions",
    shortLabel: "Combat",
    unit: "sessions",
    defaultTarget: 3,
    step: 1,
    min: 1,
    max: 14,
    description: "Combined grappling and striking sessions.",
  },
  strength_volume_kg: {
    id: "strength_volume_kg",
    label: "Strength Volume",
    shortLabel: "Volume",
    unit: "kg",
    defaultTarget: 5000,
    step: 500,
    min: 500,
    max: 100000,
    description: "Total weight multiplied by reps lifted.",
  },
  isometric_seconds: {
    id: "isometric_seconds",
    label: "Isometric Hold Time",
    shortLabel: "Holds",
    unit: "s",
    defaultTarget: 180,
    step: 30,
    min: 30,
    max: 3600,
    description: "Total seconds spent in isometric holds.",
  },
};

export const RING_METRIC_LIST: RingMetricMeta[] = Object.values(RING_METRIC_META);

export const RING_COLORS: readonly [RingColorSpec, RingColorSpec, RingColorSpec] = [
  {
    name: "outer",
    primary: "#fa114f",
    start: "#d6003c",
    end: "#ff3b7c",
    track: "rgba(250, 17, 79, 0.18)",
  },
  {
    name: "middle",
    primary: "#a8f014",
    start: "#5ee000",
    end: "#c8ff3d",
    track: "rgba(168, 240, 20, 0.18)",
  },
  {
    name: "inner",
    primary: "#1eeaef",
    start: "#00b8ff",
    end: "#4cf7f0",
    track: "rgba(30, 234, 239, 0.18)",
  },
];

export const DEFAULT_USER_PROFILE: UserProfile = {
  displayName: "",
  onboardingCompleted: false,
  rings: [
    { id: "weekly_sessions", target: 5 },
    { id: "strength_sets", target: 40 },
    { id: "cardio_km", target: 15 },
  ],
};

function isRingMetricId(value: unknown): value is RingMetricId {
  return typeof value === "string" && value in RING_METRIC_META;
}

/**
 * Safely normalizes a partial or persisted UserProfile so rings always form
 * a valid 3-slot tuple with finite, in-range targets.
 */
export function normalizeUserProfile(
  input?: Partial<UserProfile> | null
): UserProfile {
  const displayName =
    typeof input?.displayName === "string" ? input.displayName : "";
  const onboardingCompleted = Boolean(input?.onboardingCompleted);
  const rawRings = Array.isArray(input?.rings) ? input.rings : [];

  const rings = [0, 1, 2].map((idx) => {
    const fallback = DEFAULT_USER_PROFILE.rings[idx];
    const candidate = rawRings[idx] as Partial<RingConfig> | undefined;
    const id = isRingMetricId(candidate?.id) ? candidate.id : fallback.id;
    const meta = RING_METRIC_META[id];
    const rawTarget = candidate?.target;
    const target =
      typeof rawTarget === "number" && Number.isFinite(rawTarget) && rawTarget > 0
        ? Math.min(meta.max, Math.max(meta.min, rawTarget))
        : meta.defaultTarget;
    return { id, target };
  }) as [RingConfig, RingConfig, RingConfig];

  return {
    displayName,
    onboardingCompleted,
    rings,
  };
}

/**
 * Returns the Monday–Sunday ISO week bounds in local time containing referenceDate.
 */
export function getWeekBounds(referenceDate: Date = new Date()): {
  startKey: string;
  endKey: string;
  dayKeys: string[];
} {
  const weekStart = startOfWeek(referenceDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(referenceDate, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd });
  const dayKeys = days.map((d) => toDateKey(d));
  return {
    startKey: dayKeys[0],
    endKey: dayKeys[dayKeys.length - 1],
    dayKeys,
  };
}

export function computeMetricValue(
  metric: RingMetricId,
  sessions: TrainingSession[],
  dayKeys: string[]
): number {
  if (dayKeys.length === 0 || sessions.length === 0) return 0;
  const daySet = new Set(dayKeys);
  const filtered = sessions.filter((s) => daySet.has(s.date));
  if (filtered.length === 0) return 0;

  switch (metric) {
    case "weekly_sessions":
      return filtered.length;

    case "strength_sets": {
      let total = 0;
      for (const s of filtered) {
        if (s.type !== "strength" || !s.strength?.exercises) continue;
        for (const ex of s.strength.exercises) {
          total += ex.sets.length;
        }
      }
      return total;
    }

    case "cardio_km": {
      let total = 0;
      for (const s of filtered) {
        if (s.type !== "cardio" || !s.cardio) continue;
        const dist = s.cardio.distanceKm ?? 0;
        if (Number.isFinite(dist) && dist > 0) total += dist;
      }
      return Math.round(total * 100) / 100;
    }

    case "cardio_minutes": {
      let total = 0;
      for (const s of filtered) {
        if (s.type !== "cardio" || !s.cardio) continue;
        const secs = s.cardio.durationSeconds;
        const mins =
          typeof secs === "number" && secs > 0
            ? secs / 60
            : s.cardio.durationMinutes ?? 0;
        if (Number.isFinite(mins) && mins > 0) total += mins;
      }
      return Math.round(total * 10) / 10;
    }

    case "combat_sessions":
      return filtered.filter(
        (s) => s.type === "grappling" || s.type === "striking"
      ).length;

    case "strength_volume_kg": {
      let total = 0;
      for (const s of filtered) {
        if (s.type !== "strength" || !s.strength?.exercises) continue;
        for (const ex of s.strength.exercises) {
          if (ex.mode === "isometric") continue;
          total += totalVolume(
            ex.sets.filter((set) => set.weightKg > 0 && (set.reps ?? 0) > 0)
          );
        }
      }
      return Math.round(total);
    }

    case "isometric_seconds": {
      let total = 0;
      for (const s of filtered) {
        if (s.type !== "strength" || !s.strength?.exercises) continue;
        for (const ex of s.strength.exercises) {
          for (const set of ex.sets) {
            const secs = set.timeSeconds ?? 0;
            if ((ex.mode === "isometric" || !set.reps) && secs > 0) {
              total += secs;
            }
          }
        }
      }
      return Math.round(total);
    }
  }
}

export function computeDailySeries(
  metric: RingMetricId,
  sessions: TrainingSession[],
  days = 14,
  referenceDate: Date = new Date()
): DailySeriesPoint[] {
  const safeDays = Math.max(1, Math.floor(days));
  const series: DailySeriesPoint[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset--) {
    const date = subDays(referenceDate, offset);
    const dateKey = toDateKey(date);
    series.push({
      dateKey,
      label: format(date, "MMM d"),
      value: computeMetricValue(metric, sessions, [dateKey]),
    });
  }

  return series;
}

export function formatMetricValue(metric: RingMetricId, value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;

  if (metric === "cardio_km") {
    const rounded = Math.round(safe * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  }

  return Math.round(safe).toLocaleString("en-US");
}

export function computeWeeklyRings(
  profile: UserProfile,
  sessions: TrainingSession[],
  referenceDate: Date = new Date()
): ComputedRing[] {
  const normalized = normalizeUserProfile(profile);
  const { dayKeys } = getWeekBounds(referenceDate);

  return ([0, 1, 2] as const).map((slot) => {
    const config = normalized.rings[slot];
    const meta = RING_METRIC_META[config.id];
    const color = RING_COLORS[slot];
    const current = computeMetricValue(config.id, sessions, dayKeys);
    const target = config.target;
    const progress = target > 0 ? Math.max(0, current / target) : 0;

    return {
      slot,
      metric: config.id,
      meta,
      color,
      current,
      target,
      progress,
      formattedCurrent: formatMetricValue(config.id, current),
      formattedTarget: formatMetricValue(config.id, target),
    };
  });
}

export function getGreeting(name?: string, now: Date = new Date()): string {
  const hour = now.getHours();
  const base =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const trimmed = name?.trim();
  return trimmed ? `${base}, ${trimmed}` : base;
}
