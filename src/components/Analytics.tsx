"use client";

import { useCallback, useMemo, useState } from "react";
import {
  addWeeks,
  differenceInCalendarWeeks,
  format,
  startOfWeek,
  subMonths,
  subYears,
} from "date-fns";
import {
  ChevronDown,
  Dumbbell,
  Footprints,
  Heart,
  Timer,
} from "lucide-react";
import type { CardioSessionData, RunKind, TrainingSession } from "@/lib/types";
import {
  bestEpley1RM,
  formatDurationSeconds,
  formatPace,
  paceMinPerKm,
  totalVolume,
} from "@/lib/formulas";
import { formatShortDate } from "@/lib/calendar";
import { dedupeExerciseNames, isSameExercise } from "@/lib/exercises";
import {
  HeroScrubberChart,
  type ScrubberPoint,
  type ScrubberStat,
  type TimeRangeKey,
} from "./HeroScrubberChart";

interface AnalyticsProps {
  sessions: TrainingSession[];
}

type DomainTab = "strength" | "cardio";
type StrengthMetric = "volume" | "maxWeight" | "oneRm";
type IsometricMetric = "totalHold" | "bestHold" | "addedWeight";
type CardioMetric = "weeklyKm" | "pace" | "duration";

const RUN_KIND_FILTERS: { value: RunKind | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "easy", label: "Easy" },
  { value: "tempo", label: "Tempo" },
  { value: "intervals", label: "Intervals" },
  { value: "long", label: "Long" },
  { value: "race", label: "Race" },
  { value: "recovery", label: "Recovery" },
];

const RUN_KIND_LABELS: Record<RunKind, string> = {
  easy: "Easy",
  tempo: "Tempo",
  intervals: "Intervals",
  long: "Long",
  race: "Race / TT",
  recovery: "Recovery",
};

function getCardioDurationMinutes(cardio: CardioSessionData): number {
  if (
    typeof cardio.durationSeconds === "number" &&
    Number.isFinite(cardio.durationSeconds) &&
    cardio.durationSeconds > 0
  ) {
    return cardio.durationSeconds / 60;
  }
  return cardio.durationMinutes;
}

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function filterByTimeRange<T extends { dateKey: string }>(
  items: T[],
  range: TimeRangeKey
): T[] {
  if (range === "ALL" || items.length === 0) return items;
  // Anchor range cutoff to the newer of today or latest logged entry so
  // historical/future logs remain naturally browsable.
  const latestDate = parseDateKey(items[items.length - 1].dateKey);
  const now = new Date();
  const anchor = latestDate > now ? latestDate : now;

  const cutoff =
    range === "1M"
      ? subMonths(anchor, 1)
      : range === "3M"
      ? subMonths(anchor, 3)
      : range === "6M"
      ? subMonths(anchor, 6)
      : subYears(anchor, 1);

  return items.filter((item) => parseDateKey(item.dateKey) >= cutoff);
}

function formatAxisShortDate(dateKey: string): string {
  return format(parseDateKey(dateKey), "MMM d");
}

function formatSignedNumber(diff: number, decimals = 0): string {
  const abs = Math.abs(diff);
  const formatted =
    decimals > 0 ? abs.toFixed(decimals) : Math.round(abs).toLocaleString();
  return diff >= 0 ? `+${formatted}` : `-${formatted}`;
}

export function Analytics({ sessions }: AnalyticsProps) {
  const [domain, setDomain] = useState<DomainTab>("strength");
  const [strengthMetric, setStrengthMetric] = useState<StrengthMetric>("volume");
  const [isoMetric, setIsoMetric] = useState<IsometricMetric>("totalHold");
  const [cardioMetric, setCardioMetric] = useState<CardioMetric>("weeklyKm");
  const [range, setRange] = useState<TimeRangeKey>("ALL");

  const [selectedExercise, setSelectedExercise] = useState<string>("");
  const [selectedCardioType, setSelectedCardioType] = useState<string>("");
  const [selectedRunType, setSelectedRunType] = useState<string>("__all__");
  const [selectedRunKind, setSelectedRunKind] = useState<RunKind | "all">("all");

  const strengthSessions = useMemo(
    () => sessions.filter((s) => s.type === "strength" && s.strength),
    [sessions]
  );

  const cardioSessions = useMemo(
    () => sessions.filter((s) => s.type === "cardio" && s.cardio),
    [sessions]
  );

  const runSessions = useMemo(
    () =>
      cardioSessions.filter(
        (s) =>
          s.cardio!.runMode &&
          typeof s.cardio!.distanceKm === "number" &&
          s.cardio!.distanceKm > 0
      ),
    [cardioSessions]
  );

  const exerciseNames = useMemo(() => {
    const raw: string[] = [];
    for (const s of strengthSessions) {
      for (const ex of s.strength!.exercises) {
        raw.push(ex.name);
      }
    }
    return dedupeExerciseNames(raw);
  }, [strengthSessions]);

  const cardioTypes = useMemo(() => {
    const types = new Set<string>();
    for (const s of cardioSessions) {
      types.add(s.cardio!.cardioType);
    }
    return Array.from(types).sort();
  }, [cardioSessions]);

  const runCardioTypes = useMemo(() => {
    const types = new Set<string>();
    for (const s of runSessions) {
      types.add(s.cardio!.cardioType);
    }
    return Array.from(types).sort();
  }, [runSessions]);

  const activeExercise = useMemo(() => {
    if (selectedExercise) {
      const match = exerciseNames.find((n) =>
        isSameExercise(n, selectedExercise)
      );
      if (match) return match;
    }
    return exerciseNames[0] || "";
  }, [selectedExercise, exerciseNames]);

  const activeCardioType = selectedCardioType || cardioTypes[0] || "";

  const isExerciseIsometric = useCallback(
    (name: string) => {
      for (let i = strengthSessions.length - 1; i >= 0; i--) {
        const match = strengthSessions[i].strength!.exercises.find((e) =>
          isSameExercise(e.name, name)
        );
        if (match?.mode === "isometric") return true;
        if (match?.mode === "reps") return false;
      }
      return false;
    },
    [strengthSessions]
  );

  const isActiveIsometric = useMemo(
    () => (activeExercise ? isExerciseIsometric(activeExercise) : false),
    [activeExercise, isExerciseIsometric]
  );

  // ---- STRENGTH SERIES ----
  const strengthRecords = useMemo(() => {
    if (!activeExercise || isActiveIsometric) return [];
    return strengthSessions
      .map((s) => {
        const matching = s.strength!.exercises.filter(
          (e) =>
            isSameExercise(e.name, activeExercise) && e.mode !== "isometric"
        );
        if (!matching.length) return null;
        const allSets = matching.flatMap((e) => e.sets);
        const volume = totalVolume(allSets);
        const maxWeight = Math.max(...allSets.map((set) => set.weightKg), 0);
        const oneRm = Math.round(bestEpley1RM(allSets) * 10) / 10;
        const topSet = allSets.reduce(
          (best, cur) =>
            cur.weightKg > best.weightKg ||
            (cur.weightKg === best.weightKg &&
              (cur.reps ?? 0) > (best.reps ?? 0))
              ? cur
              : best,
          allSets[0]
        );
        const topSummary = topSet
          ? `${allSets.length} ${allSets.length === 1 ? "set" : "sets"} · top ${topSet.weightKg} kg × ${topSet.reps ?? 0}`
          : undefined;
        return {
          id: s.id,
          dateKey: s.date,
          dateLabel: formatShortDate(s.date),
          shortLabel: formatAxisShortDate(s.date),
          volume,
          maxWeight,
          oneRm,
          detail: topSummary,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a!.dateKey.localeCompare(b!.dateKey)) as {
      id: string;
      dateKey: string;
      dateLabel: string;
      shortLabel: string;
      volume: number;
      maxWeight: number;
      oneRm: number;
      detail?: string;
    }[];
  }, [strengthSessions, activeExercise, isActiveIsometric]);

  const filteredStrength = useMemo(
    () => filterByTimeRange(strengthRecords, range),
    [strengthRecords, range]
  );

  // ---- ISOMETRIC SERIES ----
  const isometricRecords = useMemo(() => {
    if (!activeExercise || !isActiveIsometric) return [];
    return strengthSessions
      .map((s) => {
        const matching = s.strength!.exercises.filter((e) =>
          isSameExercise(e.name, activeExercise)
        );
        if (!matching.length) return null;
        const allSets = matching.flatMap((e) => e.sets);
        const totalTime = allSets.reduce(
          (sum, set) => sum + (set.timeSeconds ?? 0),
          0
        );
        const bestHold = Math.max(
          ...allSets.map((set) => set.timeSeconds ?? 0),
          0
        );
        const maxWeight = Math.max(...allSets.map((set) => set.weightKg), 0);
        return {
          id: s.id,
          dateKey: s.date,
          dateLabel: formatShortDate(s.date),
          shortLabel: formatAxisShortDate(s.date),
          totalTime,
          bestHold,
          maxWeight,
          detail: `${allSets.length} ${allSets.length === 1 ? "hold" : "holds"} · best ${formatDurationSeconds(bestHold)}${maxWeight > 0 ? ` · +${maxWeight} kg` : ""}`,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a!.dateKey.localeCompare(b!.dateKey)) as {
      id: string;
      dateKey: string;
      dateLabel: string;
      shortLabel: string;
      totalTime: number;
      bestHold: number;
      maxWeight: number;
      detail: string;
    }[];
  }, [strengthSessions, activeExercise, isActiveIsometric]);

  const filteredIsometric = useMemo(
    () => filterByTimeRange(isometricRecords, range),
    [isometricRecords, range]
  );

  // ---- RUNNING WEEKLY DISTANCE ----
  const weeklyDistanceRecords = useMemo(() => {
    if (runSessions.length === 0) return [];
    const buckets = new Map<string, { distance: number; runs: number }>();
    let minWeekStart: Date | null = null;
    let maxWeekStart: Date | null = null;

    for (const s of runSessions) {
      const weekStart = startOfWeek(parseDateKey(s.date), { weekStartsOn: 1 });
      const key = format(weekStart, "yyyy-MM-dd");
      const prev = buckets.get(key) ?? { distance: 0, runs: 0 };
      buckets.set(key, {
        distance: prev.distance + s.cardio!.distanceKm!,
        runs: prev.runs + 1,
      });
      if (!minWeekStart || weekStart < minWeekStart) minWeekStart = weekStart;
      if (!maxWeekStart || weekStart > maxWeekStart) maxWeekStart = weekStart;
    }

    if (!minWeekStart || !maxWeekStart) return [];

    const weekSpan = differenceInCalendarWeeks(maxWeekStart, minWeekStart);
    if (weekSpan <= 24) {
      const out: {
        id: string;
        dateKey: string;
        dateLabel: string;
        shortLabel: string;
        distance: number;
        runs: number;
      }[] = [];
      for (let i = 0; i <= weekSpan; i++) {
        const wk = addWeeks(minWeekStart, i);
        const key = format(wk, "yyyy-MM-dd");
        const bucket = buckets.get(key);
        out.push({
          id: key,
          dateKey: key,
          dateLabel: `Week of ${format(wk, "MMM d, yyyy")}`,
          shortLabel: format(wk, "MMM d"),
          distance: Math.round((bucket?.distance ?? 0) * 10) / 10,
          runs: bucket?.runs ?? 0,
        });
      }
      return out;
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, bucket]) => ({
        id: key,
        dateKey: key,
        dateLabel: `Week of ${format(parseDateKey(key), "MMM d, yyyy")}`,
        shortLabel: format(parseDateKey(key), "MMM d"),
        distance: Math.round(bucket.distance * 10) / 10,
        runs: bucket.runs,
      }));
  }, [runSessions]);

  const filteredWeeklyDistance = useMemo(
    () => filterByTimeRange(weeklyDistanceRecords, range),
    [weeklyDistanceRecords, range]
  );

  // ---- RUNNING PACE ----
  const paceRecords = useMemo(() => {
    return runSessions
      .filter((s) => {
        const c = s.cardio!;
        if (selectedRunType !== "__all__" && c.cardioType !== selectedRunType) {
          return false;
        }
        if (selectedRunKind !== "all" && c.runKind !== selectedRunKind) {
          return false;
        }
        return getCardioDurationMinutes(c) > 0;
      })
      .map((s) => {
        const c = s.cardio!;
        const mins = getCardioDurationMinutes(c);
        const pace = Math.round(paceMinPerKm(mins, c.distanceKm!) * 100) / 100;
        const kindLabel = c.runKind ? RUN_KIND_LABELS[c.runKind] : undefined;
        return {
          id: s.id,
          dateKey: s.date,
          dateLabel: formatShortDate(s.date),
          shortLabel: formatAxisShortDate(s.date),
          pace,
          distanceKm: c.distanceKm!,
          detail: [
            `${c.distanceKm!.toFixed(2)} km`,
            kindLabel,
            c.cardioType,
          ]
            .filter(Boolean)
            .join(" · "),
        };
      })
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [runSessions, selectedRunType, selectedRunKind]);

  const filteredPace = useMemo(
    () => filterByTimeRange(paceRecords, range),
    [paceRecords, range]
  );

  // ---- CARDIO DURATION ----
  const cardioTimeRecords = useMemo(() => {
    if (!activeCardioType) return [];
    return cardioSessions
      .filter((s) => s.cardio!.cardioType === activeCardioType)
      .map((s) => {
        const duration =
          Math.round(getCardioDurationMinutes(s.cardio!) * 10) / 10;
        const dist = s.cardio!.distanceKm;
        return {
          id: s.id,
          dateKey: s.date,
          dateLabel: formatShortDate(s.date),
          shortLabel: formatAxisShortDate(s.date),
          duration,
          detail:
            dist && dist > 0
              ? `${activeCardioType} · ${dist.toFixed(2)} km`
              : activeCardioType,
        };
      })
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [cardioSessions, activeCardioType]);

  const filteredCardioTime = useMemo(
    () => filterByTimeRange(cardioTimeRecords, range),
    [cardioTimeRecords, range]
  );

  const cardioTimeByType = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of cardioSessions) {
      const t = s.cardio!.cardioType;
      map.set(t, (map.get(t) ?? 0) + getCardioDurationMinutes(s.cardio!));
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({
        name,
        total: Math.round(total * 10) / 10,
      }))
      .sort((a, b) => b.total - a.total);
  }, [cardioSessions]);

  // ---- RUNNING ALL-TIME SUMMARY STATS ----
  const runningSummary = useMemo(() => {
    let bestPace = Infinity;
    let longestKm = 0;
    let totalKm = 0;
    for (const s of runSessions) {
      const c = s.cardio!;
      const dist = c.distanceKm!;
      const mins = getCardioDurationMinutes(c);
      totalKm += dist;
      if (dist > longestKm) longestKm = dist;
      if (mins > 0) {
        const p = paceMinPerKm(mins, dist);
        if (p > 0 && Number.isFinite(p) && p < bestPace) bestPace = p;
      }
    }
    return {
      bestPace: bestPace === Infinity ? 0 : bestPace,
      longestKm,
      totalKm: Math.round(totalKm * 10) / 10,
    };
  }, [runSessions]);

  // ---- ACTIVE CHART CONFIG ----
  const activeChart = useMemo(() => {
    // 1. Strength — Isometric
    if (domain === "strength" && isActiveIsometric) {
      const color = isoMetric === "addedWeight" ? "#1eeaef" : "#ffd426";
      const pts: ScrubberPoint[] = filteredIsometric.map((r) => {
        const val =
          isoMetric === "totalHold"
            ? r.totalTime
            : isoMetric === "bestHold"
            ? r.bestHold
            : r.maxWeight;
        return {
          id: r.id,
          dateKey: r.dateKey,
          dateLabel: r.dateLabel,
          shortLabel: r.shortLabel,
          value: val,
          displayValue:
            isoMetric === "addedWeight"
              ? `${val}`
              : formatDurationSeconds(val),
          detail: r.detail,
        };
      });

      const bestHoldAll = isometricRecords.length
        ? Math.max(...isometricRecords.map((r) => r.bestHold))
        : 0;
      const maxWtAll = isometricRecords.length
        ? Math.max(...isometricRecords.map((r) => r.maxWeight))
        : 0;

      const stats: [ScrubberStat, ScrubberStat, ScrubberStat] = [
        {
          label: "Best Hold",
          value: bestHoldAll > 0 ? formatDurationSeconds(bestHoldAll) : "—",
          accent: "#ffd426",
        },
        {
          label: "Peak Added Wt",
          value: maxWtAll > 0 ? `+${maxWtAll} kg` : "Bodyweight",
          accent: "#1eeaef",
        },
        {
          label: "Sessions",
          value: String(filteredIsometric.length),
        },
      ];

      return {
        points: pts,
        unit: isoMetric === "addedWeight" ? "kg" : "",
        accentColor: color,
        invertY: false,
        formatAverage: (avg: number) =>
          isoMetric === "addedWeight"
            ? `${avg.toFixed(1)} kg`
            : formatDurationSeconds(Math.round(avg)),
        formatDelta: (active: ScrubberPoint, base: ScrubberPoint) => {
          const diff = active.value - base.value;
          if (Math.abs(diff) < 0.01) {
            return { text: "Baseline session", direction: "flat" as const, isPositive: true };
          }
          const pct =
            base.value > 0 ? Math.round((diff / base.value) * 100) : null;
          const label =
            isoMetric === "addedWeight"
              ? `${formatSignedNumber(diff, 1)} kg`
              : `${diff >= 0 ? "+" : "-"}${formatDurationSeconds(Math.round(Math.abs(diff)))}`;
          return {
            text: pct !== null ? `${label} (${pct >= 0 ? "+" : ""}${pct}%)` : label,
            direction: diff > 0 ? ("up" as const) : ("down" as const),
            isPositive: diff >= 0,
          };
        },
        stats,
        emptyMessage: "No isometric hold data in this time range yet.",
      };
    }

    // 2. Strength — Dynamic (Volume / Max Weight / Est. 1RM)
    if (domain === "strength") {
      const color =
        strengthMetric === "volume"
          ? "#a8f014"
          : strengthMetric === "maxWeight"
          ? "#1eeaef"
          : "#fa114f";

      const pts: ScrubberPoint[] = filteredStrength.map((r) => {
        const val =
          strengthMetric === "volume"
            ? r.volume
            : strengthMetric === "maxWeight"
            ? r.maxWeight
            : r.oneRm;
        return {
          id: r.id,
          dateKey: r.dateKey,
          dateLabel: r.dateLabel,
          shortLabel: r.shortLabel,
          value: val,
          displayValue:
            strengthMetric === "volume"
              ? Math.round(val).toLocaleString()
              : Number.isInteger(val)
              ? String(val)
              : val.toFixed(1),
          detail: r.detail,
        };
      });

      const bestVol = strengthRecords.length
        ? Math.max(...strengthRecords.map((r) => r.volume))
        : 0;
      const bestWt = strengthRecords.length
        ? Math.max(...strengthRecords.map((r) => r.maxWeight))
        : 0;
      const best1rm = strengthRecords.length
        ? Math.max(...strengthRecords.map((r) => r.oneRm))
        : 0;

      const stats: [ScrubberStat, ScrubberStat, ScrubberStat] =
        strengthMetric === "oneRm"
          ? [
              {
                label: "Peak 1RM",
                value: best1rm > 0 ? `${best1rm} kg` : "—",
                accent: "#fa114f",
              },
              {
                label: "Max Weight",
                value: bestWt > 0 ? `${bestWt} kg` : "—",
                accent: "#1eeaef",
              },
              {
                label: "Sessions",
                value: String(filteredStrength.length),
              },
            ]
          : [
              {
                label: "Best Volume",
                value: bestVol > 0 ? `${Math.round(bestVol).toLocaleString()} kg` : "—",
                accent: "#a8f014",
              },
              {
                label: "Max Weight",
                value: bestWt > 0 ? `${bestWt} kg` : "—",
                accent: "#1eeaef",
              },
              {
                label: "Sessions",
                value: String(filteredStrength.length),
              },
            ];

      return {
        points: pts,
        unit: "kg",
        accentColor: color,
        invertY: false,
        formatAverage: (avg: number) =>
          strengthMetric === "volume"
            ? `${Math.round(avg).toLocaleString()} kg`
            : `${avg.toFixed(1)} kg`,
        formatDelta: (active: ScrubberPoint, base: ScrubberPoint) => {
          const diff = active.value - base.value;
          if (Math.abs(diff) < 0.05) {
            return { text: "Baseline session", direction: "flat" as const, isPositive: true };
          }
          const pct =
            base.value > 0 ? Math.round((diff / base.value) * 100) : null;
          const decimals = strengthMetric === "volume" ? 0 : 1;
          const label = `${formatSignedNumber(diff, decimals)} kg`;
          return {
            text: pct !== null ? `${label} (${pct >= 0 ? "+" : ""}${pct}%)` : label,
            direction: diff > 0 ? ("up" as const) : ("down" as const),
            isPositive: diff >= 0,
          };
        },
        stats,
        emptyMessage:
          exerciseNames.length === 0
            ? "Log a strength session to start tracking progression."
            : "No sessions for this exercise in the selected range.",
      };
    }

    // 3. Running — Weekly Distance
    if (cardioMetric === "weeklyKm") {
      const pts: ScrubberPoint[] = filteredWeeklyDistance.map((w) => ({
        id: w.id,
        dateKey: w.dateKey,
        dateLabel: w.dateLabel,
        shortLabel: w.shortLabel,
        value: w.distance,
        displayValue: w.distance.toFixed(1),
        detail: `${w.runs} ${w.runs === 1 ? "run" : "runs"} logged`,
      }));

      const stats: [ScrubberStat, ScrubberStat, ScrubberStat] = [
        {
          label: "Best Pace",
          value:
            runningSummary.bestPace > 0
              ? `${formatPace(runningSummary.bestPace)} /km`
              : "—",
          accent: "#1eeaef",
        },
        {
          label: "Longest Run",
          value:
            runningSummary.longestKm > 0
              ? `${runningSummary.longestKm.toFixed(2)} km`
              : "—",
        },
        {
          label: "Total Distance",
          value: `${runningSummary.totalKm.toFixed(1)} km`,
          accent: "#a8f014",
        },
      ];

      return {
        points: pts,
        unit: "km",
        accentColor: "#1eeaef",
        invertY: false,
        formatAverage: (avg: number) => `${avg.toFixed(1)} km/wk`,
        formatDelta: (active: ScrubberPoint, base: ScrubberPoint) => {
          const diff = active.value - base.value;
          if (Math.abs(diff) < 0.05) {
            return { text: "Baseline week", direction: "flat" as const, isPositive: true };
          }
          return {
            text: `${formatSignedNumber(diff, 1)} km vs start`,
            direction: diff > 0 ? ("up" as const) : ("down" as const),
            isPositive: diff >= 0,
          };
        },
        stats,
        emptyMessage: "Enable Run Mode and log distance (km) to track weekly mileage.",
      };
    }

    // 4. Running — Pace (min/km, inverted Y so faster curves UP)
    if (cardioMetric === "pace") {
      const pts: ScrubberPoint[] = filteredPace.map((p) => ({
        id: p.id,
        dateKey: p.dateKey,
        dateLabel: p.dateLabel,
        shortLabel: p.shortLabel,
        value: p.pace,
        displayValue: formatPace(p.pace),
        detail: p.detail,
      }));

      const stats: [ScrubberStat, ScrubberStat, ScrubberStat] = [
        {
          label: "Best Pace",
          value:
            runningSummary.bestPace > 0
              ? `${formatPace(runningSummary.bestPace)} /km`
              : "—",
          accent: "#1eeaef",
        },
        {
          label: "Longest Run",
          value:
            runningSummary.longestKm > 0
              ? `${runningSummary.longestKm.toFixed(2)} km`
              : "—",
        },
        {
          label: "Runs Shown",
          value: String(filteredPace.length),
        },
      ];

      return {
        points: pts,
        unit: "/km",
        accentColor: "#1eeaef",
        invertY: true,
        formatAverage: (avg: number) => `${formatPace(avg)} /km`,
        formatDelta: (active: ScrubberPoint, base: ScrubberPoint) => {
          const diffMin = active.value - base.value;
          const diffSec = Math.round(Math.abs(diffMin) * 60);
          if (diffSec < 1) {
            return { text: "Baseline pace", direction: "flat" as const, isPositive: true };
          }
          const faster = diffMin < 0;
          return {
            text: `${faster ? "-" : "+"}${formatDurationSeconds(diffSec)} /km ${faster ? "faster" : "slower"}`,
            direction: faster ? ("up" as const) : ("down" as const),
            isPositive: faster,
          };
        },
        stats,
        emptyMessage:
          selectedRunKind !== "all" || selectedRunType !== "__all__"
            ? "No runs match the selected filters."
            : "Log runs with distance (km) to chart pace progression.",
      };
    }

    // 5. Cardio — Duration
    const pts: ScrubberPoint[] = filteredCardioTime.map((c) => ({
      id: c.id,
      dateKey: c.dateKey,
      dateLabel: c.dateLabel,
      shortLabel: c.shortLabel,
      value: c.duration,
      displayValue: Number.isInteger(c.duration)
        ? String(c.duration)
        : c.duration.toFixed(1),
      detail: c.detail,
    }));

    const totalMins = filteredCardioTime.reduce((sum, c) => sum + c.duration, 0);
    const avgMins =
      filteredCardioTime.length > 0 ? totalMins / filteredCardioTime.length : 0;

    const stats: [ScrubberStat, ScrubberStat, ScrubberStat] = [
      {
        label: "Total Time",
        value: totalMins > 0 ? `${Math.round(totalMins)} min` : "—",
        accent: "#a8f014",
      },
      {
        label: "Avg Session",
        value: avgMins > 0 ? `${avgMins.toFixed(0)} min` : "—",
        accent: "#1eeaef",
      },
      {
        label: "Sessions",
        value: String(filteredCardioTime.length),
      },
    ];

    return {
      points: pts,
      unit: "min",
      accentColor: "#a8f014",
      invertY: false,
      formatAverage: (avg: number) => `${avg.toFixed(0)} min`,
      formatDelta: (active: ScrubberPoint, base: ScrubberPoint) => {
        const diff = active.value - base.value;
        if (Math.abs(diff) < 0.2) {
          return { text: "Baseline session", direction: "flat" as const, isPositive: true };
        }
        return {
          text: `${formatSignedNumber(diff, 0)} min vs start`,
          direction: diff > 0 ? ("up" as const) : ("down" as const),
          isPositive: diff >= 0,
        };
      },
      stats,
      emptyMessage: "No cardio sessions logged in this range yet.",
    };
  }, [
    domain,
    isActiveIsometric,
    isoMetric,
    strengthMetric,
    cardioMetric,
    filteredIsometric,
    isometricRecords,
    filteredStrength,
    strengthRecords,
    exerciseNames.length,
    filteredWeeklyDistance,
    filteredPace,
    filteredCardioTime,
    runningSummary,
    selectedRunKind,
    selectedRunType,
  ]);

  const maxCardioTypeTotal = cardioTimeByType[0]?.total ?? 1;

  return (
    <div className="squircle-card overflow-hidden">
      {/* Top Domain Switcher */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line-subtle)] px-5 py-4">
        <div className="grid w-full grid-cols-2 gap-1 rounded-full bg-[#0a0d13] p-1">
          <button
            type="button"
            onClick={() => setDomain("strength")}
            className={[
              "flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold transition active:scale-[0.98]",
              domain === "strength"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
            ].join(" ")}
          >
            <Dumbbell className="h-3.5 w-3.5 text-[#a8f014]" />
            Strength
          </button>
          <button
            type="button"
            onClick={() => setDomain("cardio")}
            className={[
              "flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold transition active:scale-[0.98]",
              domain === "cardio"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
            ].join(" ")}
          >
            <Footprints className="h-3.5 w-3.5 text-[#1eeaef]" />
            Running &amp; Cardio
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Exercise Selector (Strength) */}
        {domain === "strength" && exerciseNames.length > 0 && (
          <div className="flex items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <select
                aria-label="Select exercise"
                value={activeExercise}
                onChange={(e) => setSelectedExercise(e.target.value)}
                className="w-full appearance-none rounded-2xl bg-[var(--bg-elevated)] py-2.5 pl-3.5 pr-9 text-sm font-semibold text-[var(--ink-primary)] outline-none transition hover:bg-[var(--bg-hover)] focus:ring-1 focus:ring-[var(--lime-active)]/60"
              >
                {exerciseNames.map((n) => {
                  const isIso = isExerciseIsometric(n);
                  return (
                    <option key={n} value={n}>
                      {n}
                      {isIso ? " (Isometric)" : ""}
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>

            {isActiveIsometric ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ffd426]/15 px-2.5 py-1 text-xs font-semibold text-[#ffd426]">
                <Timer className="h-3.5 w-3.5" />
                Isometric
              </span>
            ) : null}
          </div>
        )}

        {/* #05 Segmented Metric Toggle Pill */}
        {domain === "strength" && !isActiveIsometric && (
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#0a0d13] p-1">
            {(
              [
                { id: "volume", label: "Volume", color: "#a8f014", darkInk: true },
                { id: "maxWeight", label: "Max Wt", color: "#1eeaef", darkInk: true },
                { id: "oneRm", label: "Est. 1RM", color: "#fa114f", darkInk: false },
              ] as const
            ).map((opt) => {
              const active = strengthMetric === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStrengthMetric(opt.id)}
                  className="rounded-xl py-1.5 text-xs font-semibold transition active:scale-[0.98]"
                  style={
                    active
                      ? {
                          backgroundColor: opt.color,
                          color: opt.darkInk ? "#06080c" : "#f3f6fb",
                        }
                      : { color: "var(--ink-muted)" }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {domain === "strength" && isActiveIsometric && (
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#0a0d13] p-1">
            {(
              [
                { id: "totalHold", label: "Total Hold", color: "#ffd426" },
                { id: "bestHold", label: "Best Hold", color: "#ffd426" },
                { id: "addedWeight", label: "Added Wt", color: "#1eeaef" },
              ] as const
            ).map((opt) => {
              const active = isoMetric === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIsoMetric(opt.id)}
                  className="rounded-xl py-1.5 text-xs font-semibold transition active:scale-[0.98]"
                  style={
                    active
                      ? { backgroundColor: opt.color, color: "#06080c" }
                      : { color: "var(--ink-muted)" }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {domain === "cardio" && (
          <>
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#0a0d13] p-1">
              {(
                [
                  { id: "weeklyKm", label: "Weekly km", color: "#1eeaef" },
                  { id: "pace", label: "Pace", color: "#1eeaef" },
                  { id: "duration", label: "Duration", color: "#a8f014" },
                ] as const
              ).map((opt) => {
                const active = cardioMetric === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCardioMetric(opt.id)}
                    className="rounded-xl py-1.5 text-xs font-semibold transition active:scale-[0.98]"
                    style={
                      active
                        ? { backgroundColor: opt.color, color: "#06080c" }
                        : { color: "var(--ink-muted)" }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {cardioMetric === "pace" && (
              <div className="space-y-2.5">
                {runCardioTypes.length > 1 && (
                  <div className="relative">
                    <select
                      aria-label="Filter run type"
                      value={selectedRunType}
                      onChange={(e) => setSelectedRunType(e.target.value)}
                      className="w-full appearance-none rounded-2xl bg-[var(--bg-elevated)] py-2 pl-3.5 pr-9 text-xs font-semibold text-[var(--ink-primary)] outline-none"
                    >
                      <option value="__all__">All Run Types</option>
                      {runCardioTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
                  </div>
                )}

                <div className="no-scrollbar flex gap-1.5 overflow-x-auto sm:flex-wrap">
                  {RUN_KIND_FILTERS.map((f) => {
                    const active = selectedRunKind === f.value;
                    return (
                      <button
                        key={f.value}
                        type="button"
                        onClick={() => setSelectedRunKind(f.value)}
                        className={[
                          "shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition active:scale-95",
                          active
                            ? "bg-[#1eeaef] text-[#06080c]"
                            : "bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                        ].join(" ")}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {cardioMetric === "duration" && cardioTypes.length > 0 && (
              <div className="relative">
                <select
                  aria-label="Select cardio type"
                  value={activeCardioType}
                  onChange={(e) => setSelectedCardioType(e.target.value)}
                  className="w-full appearance-none rounded-2xl bg-[var(--bg-elevated)] py-2.5 pl-3.5 pr-9 text-sm font-semibold text-[var(--ink-primary)] outline-none"
                >
                  {cardioTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
              </div>
            )}
          </>
        )}

        {/* Main #05 Full-Bleed Hero Scrubber Chart */}
        <HeroScrubberChart
          points={activeChart.points}
          unit={activeChart.unit}
          accentColor={activeChart.accentColor}
          invertY={activeChart.invertY}
          formatAverage={activeChart.formatAverage}
          formatDelta={activeChart.formatDelta}
          range={range}
          onRangeChange={setRange}
          stats={activeChart.stats}
          emptyMessage={activeChart.emptyMessage}
        />

        {/* Borderless Cardio Breakdown by Type (when on Duration) */}
        {domain === "cardio" &&
          cardioMetric === "duration" &&
          cardioTimeByType.length > 0 && (
            <div className="border-t border-[var(--line-subtle)] pt-4">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                <Heart className="h-3.5 w-3.5 text-[#1eeaef]" />
                All-time duration by activity
              </p>
              <div className="space-y-2.5">
                {cardioTimeByType.map((row) => {
                  const pct = Math.max(
                    8,
                    Math.round((row.total / maxCardioTypeTotal) * 100)
                  );
                  return (
                    <div key={row.name} className="space-y-1">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-[var(--ink-primary)]">
                          {row.name}
                        </span>
                        <span className="font-semibold tabular-nums text-[var(--ink-secondary)]">
                          {Math.round(row.total)} min
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div
                          className="h-full rounded-full bg-[#1eeaef]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
      </div>
    </div>
  );
}
