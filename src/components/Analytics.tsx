"use client";

import { useCallback, useMemo, useState } from "react";
import { addWeeks, differenceInCalendarWeeks, format, startOfWeek } from "date-fns";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  BarChart,
  Bar,
} from "recharts";
import {
  BarChart3,
  Activity,
  Timer,
  Gauge,
  Dumbbell,
  Heart,
  Footprints,
} from "lucide-react";
import type { CardioSessionData, RunKind, TrainingSession } from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import {
  bestEpley1RM,
  formatDurationSeconds,
  formatPace,
  paceMinPerKm,
  totalVolume,
} from "@/lib/formulas";
import { formatShortDate } from "@/lib/calendar";
import { dedupeExerciseNames, isSameExercise } from "@/lib/exercises";

interface AnalyticsProps {
  sessions: TrainingSession[];
}

type Tab =
  | "strength-volume"
  | "strength-1rm"
  | "run-weekly"
  | "cardio-pace"
  | "cardio-time";

const RUN_KIND_FILTERS: { value: RunKind | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "easy", label: "Easy" },
  { value: "tempo", label: "Tempo" },
  { value: "intervals", label: "Intervals" },
  { value: "long", label: "Long" },
  { value: "race", label: "Race / TT" },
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

const GRID = "#1c2230";
const TICK = "#7a8499";
const TOOLTIP_STYLE = {
  borderRadius: 14,
  border: "1px solid rgba(215, 226, 245, 0.14)",
  background: "#181d26",
  boxShadow: "0 12px 28px rgba(5, 7, 11, 0.55)",
  fontSize: 12,
  color: "#f0f3f8",
};

export function Analytics({ sessions }: AnalyticsProps) {
  const [tab, setTab] = useState<Tab>("strength-volume");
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

  const dynamicExerciseNames = useMemo(() => {
    const raw: string[] = [];
    for (const s of strengthSessions) {
      for (const ex of s.strength!.exercises) {
        if (ex.mode !== "isometric") {
          raw.push(ex.name);
        }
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
    const pool = tab === "strength-1rm" ? dynamicExerciseNames : exerciseNames;
    if (selectedExercise) {
      const match = pool.find((n) => isSameExercise(n, selectedExercise));
      if (match) return match;
    }
    return pool[0] || "";
  }, [tab, selectedExercise, dynamicExerciseNames, exerciseNames]);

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

  const isActiveExerciseIsometric = useMemo(() => {
    if (!activeExercise) return false;
    return isExerciseIsometric(activeExercise);
  }, [isExerciseIsometric, activeExercise]);

  const isometricTimeData = useMemo(() => {
    if (!activeExercise || !isActiveExerciseIsometric) return [];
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
          date: s.date,
          label: formatShortDate(s.date),
          totalTime,
          bestHold,
          maxWeight,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a!.date.localeCompare(b!.date)) as {
      date: string;
      label: string;
      totalTime: number;
      bestHold: number;
      maxWeight: number;
    }[];
  }, [strengthSessions, activeExercise, isActiveExerciseIsometric]);

  const volumeData = useMemo(() => {
    if (!activeExercise) return [];
    return strengthSessions
      .map((s) => {
        const matching = s.strength!.exercises.filter((e) =>
          isSameExercise(e.name, activeExercise)
        );
        if (!matching.length) return null;
        const allSets = matching.flatMap((e) => e.sets);
        const volume = totalVolume(allSets);
        const maxWeight = Math.max(...allSets.map((set) => set.weightKg), 0);
        return {
          date: s.date,
          label: formatShortDate(s.date),
          volume,
          maxWeight,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a!.date.localeCompare(b!.date)) as {
      date: string;
      label: string;
      volume: number;
      maxWeight: number;
    }[];
  }, [strengthSessions, activeExercise]);

  const oneRmData = useMemo(() => {
    if (!activeExercise || isActiveExerciseIsometric) return [];
    return strengthSessions
      .map((s) => {
        const matching = s.strength!.exercises.filter(
          (e) =>
            isSameExercise(e.name, activeExercise) && e.mode !== "isometric"
        );
        if (!matching.length) return null;
        const allSets = matching.flatMap((e) => e.sets);
        return {
          date: s.date,
          label: formatShortDate(s.date),
          oneRm: Math.round(bestEpley1RM(allSets) * 10) / 10,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a!.date.localeCompare(b!.date)) as {
      date: string;
      label: string;
      oneRm: number;
    }[];
  }, [strengthSessions, activeExercise, isActiveExerciseIsometric]);

  // Running PR Summary Strip stats
  const runningPrs = useMemo(() => {
    if (runSessions.length === 0) {
      return {
        bestPace: 0,
        bestPaceMeta: "",
        longestKm: 0,
        longestMeta: "",
        totalKm: 0,
        runCount: 0,
      };
    }

    let bestPace = Infinity;
    let bestPaceMeta = "";
    let longestKm = 0;
    let longestMeta = "";
    let totalKm = 0;

    for (const s of runSessions) {
      const c = s.cardio!;
      const dist = c.distanceKm!;
      const mins = getCardioDurationMinutes(c);
      totalKm += dist;

      if (dist > longestKm) {
        longestKm = dist;
        longestMeta = formatShortDate(s.date);
      }

      if (mins > 0) {
        const pace = paceMinPerKm(mins, dist);
        if (pace > 0 && Number.isFinite(pace) && pace < bestPace) {
          bestPace = pace;
          bestPaceMeta = `${dist.toFixed(1)} km · ${formatShortDate(s.date)}`;
        }
      }
    }

    return {
      bestPace: bestPace === Infinity ? 0 : bestPace,
      bestPaceMeta,
      longestKm,
      longestMeta,
      totalKm: Math.round(totalKm * 10) / 10,
      runCount: runSessions.length,
    };
  }, [runSessions]);

  // Weekly Distance (Monday-start ISO weeks)
  const weeklyDistanceData = useMemo(() => {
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
        weekKey: string;
        label: string;
        distance: number;
        runs: number;
      }[] = [];
      for (let i = 0; i <= weekSpan; i++) {
        const wk = addWeeks(minWeekStart, i);
        const key = format(wk, "yyyy-MM-dd");
        const bucket = buckets.get(key);
        out.push({
          weekKey: key,
          label: format(wk, "MMM d"),
          distance: Math.round((bucket?.distance ?? 0) * 10) / 10,
          runs: bucket?.runs ?? 0,
        });
      }
      return out;
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, bucket]) => ({
        weekKey: key,
        label: format(parseDateKey(key), "MMM d"),
        distance: Math.round(bucket.distance * 10) / 10,
        runs: bucket.runs,
      }));
  }, [runSessions]);

  const cardioTimeData = useMemo(() => {
    if (!activeCardioType) return [];
    return cardioSessions
      .filter((s) => s.cardio!.cardioType === activeCardioType)
      .map((s) => ({
        date: s.date,
        label: formatShortDate(s.date),
        duration: Math.round(getCardioDurationMinutes(s.cardio!) * 10) / 10,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [cardioSessions, activeCardioType]);

  const cardioTimeByType = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of cardioSessions) {
      const t = s.cardio!.cardioType;
      map.set(t, (map.get(t) ?? 0) + getCardioDurationMinutes(s.cardio!));
    }
    return Array.from(map.entries()).map(([name, total]) => ({
      name,
      total: Math.round(total * 10) / 10,
    }));
  }, [cardioSessions]);

  const paceData = useMemo(() => {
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
        const pace = paceMinPerKm(mins, c.distanceKm!);
        return {
          date: s.date,
          label: formatShortDate(s.date),
          pace: Math.round(pace * 100) / 100,
          paceLabel: formatPace(pace),
          distanceKm: c.distanceKm!,
          type: c.cardioType,
          runKindLabel: c.runKind ? RUN_KIND_LABELS[c.runKind] : undefined,
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [runSessions, selectedRunType, selectedRunKind]);

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    {
      id: "strength-volume",
      label: "Volume & Intensity",
      icon: <Dumbbell className="h-3.5 w-3.5" />,
    },
    {
      id: "strength-1rm",
      label: "Calculated 1RM",
      icon: <BarChart3 className="h-3.5 w-3.5" />,
    },
    {
      id: "run-weekly",
      label: "Weekly Distance",
      icon: <Footprints className="h-3.5 w-3.5" />,
    },
    {
      id: "cardio-pace",
      label: "Pace (min/km)",
      icon: <Gauge className="h-3.5 w-3.5" />,
    },
    {
      id: "cardio-time",
      label: "Total Time",
      icon: <Timer className="h-3.5 w-3.5" />,
    },
  ];

  const isStrengthTab = tab.startsWith("strength");
  const isRunningTab = tab === "run-weekly" || tab === "cardio-pace";

  return (
    <div className="squircle-card overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-[var(--line-subtle)] px-5 py-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--lime-active)] ring-1 ring-[var(--line-subtle)]">
          <Activity className="h-4 w-4" />
        </span>
        <h2 className="font-display text-[18px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
          Progress Analytics
        </h2>
      </div>

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-[var(--line-subtle)] px-4 py-3 sm:flex-wrap">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={[
              "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition active:scale-95",
              tab === t.id
                ? t.id.startsWith("strength")
                  ? "bg-[var(--lime-active)] text-[var(--ink-on-neon)]"
                  : "bg-[#1ab8ff] text-[#06131c]"
                : "bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]",
            ].join(" ")}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-5">
        {isStrengthTab && exerciseNames.length > 0 && (
          <div className="mb-4">
            <label className="mb-1.5 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Exercise
            </label>
            <select
              value={activeExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              className="w-full max-w-xs rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] outline-none transition focus:border-[var(--lime-active)]/60"
            >
              {(tab === "strength-1rm"
                ? dynamicExerciseNames
                : exerciseNames
              ).map((n) => {
                const isIso = isExerciseIsometric(n);
                return (
                  <option key={n} value={n}>
                    {n} {isIso && tab !== "strength-1rm" ? "⏱️ (Isometric)" : ""}
                  </option>
                );
              })}
            </select>
            {tab === "strength-1rm" && dynamicExerciseNames.length === 0 && (
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Isometric exercises are excluded from 1RM analysis.
              </p>
            )}
          </div>
        )}

        {/* Running PR Summary Strip (borderless 3-column hairline grid) */}
        {isRunningTab && (
          <div className="mb-5 grid grid-cols-3 divide-x divide-[var(--line-subtle)] border-y border-[var(--line-subtle)] py-3.5">
            <div className="px-2 text-center sm:px-4">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Best Pace
              </p>
              <p className="font-display mt-0.5 text-lg font-bold tabular-nums tracking-[-0.02em] text-[#1ab8ff] sm:text-xl">
                {runningPrs.bestPace > 0 ? formatPace(runningPrs.bestPace) : "—"}
                {runningPrs.bestPace > 0 && (
                  <span className="ml-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#1ab8ff]/80">
                    /km
                  </span>
                )}
              </p>
              <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                {runningPrs.bestPaceMeta || "No runs yet"}
              </p>
            </div>
            <div className="px-2 text-center sm:px-4">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Longest Run
              </p>
              <p className="font-display mt-0.5 text-lg font-bold tabular-nums tracking-[-0.02em] text-[var(--ink-primary)] sm:text-xl">
                {runningPrs.longestKm > 0
                  ? runningPrs.longestKm.toFixed(2)
                  : "—"}
                {runningPrs.longestKm > 0 && (
                  <span className="ml-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#1ab8ff]">
                    km
                  </span>
                )}
              </p>
              <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                {runningPrs.longestMeta || "Log distance (km)"}
              </p>
            </div>
            <div className="px-2 text-center sm:px-4">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Total Distance
              </p>
              <p className="font-display mt-0.5 text-lg font-bold tabular-nums tracking-[-0.02em] text-[var(--ink-primary)] sm:text-xl">
                {runningPrs.totalKm > 0 ? runningPrs.totalKm.toFixed(1) : "0.0"}
                <span className="ml-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#1ab8ff]">
                  km
                </span>
              </p>
              <p className="truncate font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                {runningPrs.runCount}{" "}
                {runningPrs.runCount === 1 ? "run" : "runs"}
              </p>
            </div>
          </div>
        )}

        {tab === "strength-volume" && isActiveExerciseIsometric && (
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-sm text-[var(--ink-secondary)]">
                  Hold duration progression for{" "}
                  <strong className="font-semibold text-[#ffd426]">
                    {activeExercise || "—"}
                  </strong>
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Tracking total hold duration and best single hold
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#ffd426]/15 px-2.5 py-0.5 text-xs font-semibold text-[#ffd426] ring-1 ring-[#ffd426]/30">
                <Timer className="h-3 w-3" /> Isometric
              </span>
            </div>

            {isometricTimeData.length === 0 ? (
              <EmptyChart message="No isometric hold data for this exercise yet." />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={isometricTimeData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="time"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(sec) => formatDurationSeconds(sec)}
                    />
                    {isometricTimeData.some((d) => d.maxWeight > 0) && (
                      <YAxis
                        yAxisId="weight"
                        orientation="right"
                        tick={{ fontSize: 11, fill: TICK }}
                        axisLine={false}
                        tickLine={false}
                        unit=" kg"
                      />
                    )}
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, name) => [
                        name === "maxWeight"
                          ? `${value} kg`
                          : formatDurationSeconds(Number(value)),
                        name === "totalTime"
                          ? "Total Hold Time"
                          : name === "bestHold"
                          ? "Best Set Hold"
                          : "Added Weight",
                      ]}
                    />
                    <Legend wrapperStyle={{ color: TICK }} />
                    <Line
                      yAxisId="time"
                      type="monotone"
                      dataKey="totalTime"
                      name="Total Hold Time"
                      stroke="#ffd426"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#ffd426" }}
                      activeDot={{ r: 6 }}
                    />
                    <Line
                      yAxisId="time"
                      type="monotone"
                      dataKey="bestHold"
                      name="Best Set Hold"
                      stroke="#ffe370"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: "#ffe370" }}
                    />
                    {isometricTimeData.some((d) => d.maxWeight > 0) && (
                      <Line
                        yAxisId="weight"
                        type="monotone"
                        dataKey="maxWeight"
                        name="Added Weight"
                        stroke="#1ab8ff"
                        strokeWidth={1.5}
                        dot={{ r: 3, fill: "#1ab8ff" }}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "strength-volume" && !isActiveExerciseIsometric && (
          <div>
            <p className="mb-3 text-sm text-[var(--ink-muted)]">
              Weight (kg) and total volume over time for{" "}
              <strong className="text-[var(--ink-primary)]">{activeExercise || "—"}</strong>
            </p>
            {volumeData.length === 0 ? (
              <EmptyChart message="No strength data (kg) for this exercise yet." />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={volumeData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      label={{
                        value: "Volume (kg)",
                        angle: -90,
                        position: "insideLeft",
                        style: { fontSize: 11, fill: TICK },
                      }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      label={{
                        value: "Max weight (kg)",
                        angle: 90,
                        position: "insideRight",
                        style: { fontSize: 11, fill: TICK },
                      }}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, name) => [
                        `${value} kg`,
                        name === "volume" ? "Total Volume" : "Max Weight",
                      ]}
                    />
                    <Legend wrapperStyle={{ color: TICK }} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="volume"
                      name="Total Volume"
                      stroke={SESSION_COLORS.strength.hex}
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: SESSION_COLORS.strength.hex }}
                      activeDot={{ r: 6 }}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="maxWeight"
                      name="Max Weight"
                      stroke="#1ab8ff"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: "#1ab8ff" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "strength-1rm" && (
          <div>
            <p className="mb-1 text-sm text-[var(--ink-muted)]">
              Estimated 1-Rep Max (Epley) for{" "}
              <strong className="text-[var(--ink-primary)]">{activeExercise || "—"}</strong>
            </p>
            <p className="mb-3 text-[11px] text-[var(--ink-muted)]">
              Formula: 1RM = weight × (1 + reps / 30) · results in kg ·
              isometric exercises excluded
            </p>
            {oneRmData.length === 0 ? (
              <EmptyChart
                message={
                  dynamicExerciseNames.length === 0
                    ? "No repetition-based exercises found. 1RM is calculated in kg for weight & reps, while isometric exercises track hold duration."
                    : "No 1RM data (kg) for this exercise yet."
                }
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={oneRmData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      unit=" kg"
                      domain={["auto", "auto"]}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value) => [`${value} kg`, "Est. 1RM"]}
                    />
                    <Line
                      type="monotone"
                      dataKey="oneRm"
                      name="Est. 1RM (kg)"
                      stroke={SESSION_COLORS.strength.hex}
                      strokeWidth={2.5}
                      dot={{ r: 5, fill: SESSION_COLORS.strength.hex }}
                      activeDot={{ r: 7 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "run-weekly" && (
          <div>
            <p className="mb-1 text-sm text-[var(--ink-muted)]">
              Weekly distance (km/week)
            </p>
            <p className="mb-3 text-[11px] text-[var(--ink-muted)]">
              Monday–Sunday ISO weeks · includes Run Mode sessions with
              distance (km)
            </p>
            {weeklyDistanceData.length === 0 ? (
              <EmptyChart message="No run distance data yet. Enable Run Mode and log distance (km)." />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyDistanceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      unit=" km"
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, _name, item) => {
                        const runs = (item?.payload as { runs?: number })?.runs;
                        const suffix =
                          typeof runs === "number"
                            ? ` (${runs} ${runs === 1 ? "run" : "runs"})`
                            : "";
                        return [`${Number(value).toFixed(1)} km${suffix}`, "Distance"];
                      }}
                    />
                    <Bar
                      dataKey="distance"
                      name="Distance (km)"
                      fill={SESSION_COLORS.cardio.hex}
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "cardio-pace" && (
          <div>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm text-[var(--ink-muted)]">
                  Pace (min/km) over time
                  {selectedRunType !== "__all__" ? (
                    <>
                      {" "}
                      for{" "}
                      <strong className="text-[var(--ink-primary)]">
                        {selectedRunType}
                      </strong>
                    </>
                  ) : null}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Lower is faster · metric only (km, min/km)
                </p>
              </div>
              {runCardioTypes.length > 0 && (
                <select
                  value={selectedRunType}
                  onChange={(e) => setSelectedRunType(e.target.value)}
                  className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--ink-primary)] outline-none transition focus:border-[#1ab8ff]/60 sm:w-48"
                >
                  <option value="__all__">All Run Types</option>
                  {runCardioTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Run Kind Filter Pills */}
            <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto sm:flex-wrap">
              {RUN_KIND_FILTERS.map((f) => {
                const active = selectedRunKind === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setSelectedRunKind(f.value)}
                    className={[
                      "shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition active:scale-95",
                      active
                        ? "border-[#1ab8ff] bg-[#1ab8ff] text-[#06131c]"
                        : "border-[var(--line-strong)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]",
                    ].join(" ")}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {paceData.length === 0 ? (
              <EmptyChart
                message={
                  selectedRunKind !== "all" || selectedRunType !== "__all__"
                    ? "No runs match the selected filters (km, min/km)."
                    : "No run-mode pace data yet. Enable Run Mode and log distance (km)."
                }
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={paceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: TICK }}
                      axisLine={false}
                      tickLine={false}
                      domain={["auto", "auto"]}
                      tickFormatter={(v) => formatPace(v)}
                      reversed
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, _name, item) => {
                        const payload = item?.payload as {
                          distanceKm?: number;
                          type?: string;
                          runKindLabel?: string;
                        };
                        const extras = [
                          payload?.distanceKm
                            ? `${payload.distanceKm.toFixed(2)} km`
                            : null,
                          payload?.runKindLabel ?? null,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return [
                          `${formatPace(Number(value))} min/km${
                            extras ? ` (${extras})` : ""
                          }`,
                          payload?.type ?? "Pace",
                        ];
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="pace"
                      name="Pace (min/km)"
                      stroke={SESSION_COLORS.cardio.hex}
                      strokeWidth={2.5}
                      dot={{ r: 5, fill: SESSION_COLORS.cardio.hex }}
                      activeDot={{ r: 7 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "cardio-time" && (
          <div className="space-y-6">
            <div>
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[var(--ink-muted)]">
                  Duration progression for{" "}
                  <strong className="text-[var(--ink-primary)]">
                    {activeCardioType || "—"}
                  </strong>
                </p>
                {cardioTypes.length > 0 && (
                  <select
                    value={activeCardioType}
                    onChange={(e) => setSelectedCardioType(e.target.value)}
                    className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--ink-primary)] outline-none transition focus:border-[#1ab8ff]/60 sm:w-48"
                  >
                    {cardioTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {cardioTimeData.length === 0 ? (
                <EmptyChart message="No cardio sessions for this type yet." />
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={cardioTimeData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: TICK }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: TICK }}
                        axisLine={false}
                        tickLine={false}
                        unit=" min"
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value) => [`${value} min`, "Duration"]}
                      />
                      <Line
                        type="monotone"
                        dataKey="duration"
                        name="Duration (min)"
                        stroke={SESSION_COLORS.cardio.hex}
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: SESSION_COLORS.cardio.hex }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div>
              <p className="mb-3 flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                <Heart className="h-3.5 w-3.5 text-[#1ab8ff]" />
                Total time by cardio type (all sessions)
              </p>
              {cardioTimeByType.length === 0 ? (
                <EmptyChart message="No cardio data yet." />
              ) : (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cardioTimeByType}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: TICK }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: TICK }}
                        axisLine={false}
                        tickLine={false}
                        unit=" min"
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value) => [`${value} min`, "Total time"]}
                      />
                      <Bar
                        dataKey="total"
                        name="Total minutes"
                        fill={SESSION_COLORS.cardio.hex}
                        radius={[8, 8, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-48 items-center justify-center rounded-[20px] border border-dashed border-[var(--line-strong)] bg-[var(--bg-canvas)]/55">
      <p className="px-4 text-center text-sm text-[var(--ink-muted)]">{message}</p>
    </div>
  );
}
