"use client";

import { useMemo } from "react";
import { m } from "motion/react";
import NumberFlow from "@number-flow/react";
import { ChevronRight, Play, User } from "lucide-react";
import type {
  RingMetricId,
  SessionType,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import {
  computeDailySeries,
  computeWeeklyRings,
  getGreeting,
  getWeekBounds,
  type DailySeriesPoint,
} from "@/lib/rings";
import { format, toDateKey } from "@/lib/calendar";
import { ActivityRings } from "./ActivityRings";
import { SpotlightCard } from "./reactbits/SpotlightCard";
import { ShinyText } from "./reactbits/ShinyText";

export interface SummaryViewProps {
  profile: UserProfile;
  sessions: TrainingSession[];
  templates: WorkoutTemplate[];
  onOpenSettings: () => void;
  onOpenTab: (tab: "workout" | "calendar" | "trends") => void;
  onSelectDate: (dateKey: string) => void;
  onLaunchSession: (type: SessionType) => void;
  onLaunchTemplate: (template: WorkoutTemplate) => void;
}

const METRIC_UNIT_MAP: Record<RingMetricId, string> = {
  weekly_sessions: "SESS",
  strength_sets: "SETS",
  cardio_km: "KM",
  cardio_minutes: "MIN",
  combat_sessions: "SESS",
  strength_volume_kg: "KG",
  isometric_seconds: "SEC",
};

const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];

interface MicroBarChartProps {
  series: DailySeriesPoint[];
  accentColor: string;
  label: string;
}

function VerticalTickChart({ series, accentColor, label }: MicroBarChartProps) {
  const maxVal = useMemo(
    () => Math.max(1, ...series.map((d) => d.value)),
    [series]
  );

  // Interleave each daily bar with a faint uniform guide tick to match the dense
  // Apple Fitness vertical tick cadence while plotting only truthful daily values.
  const chartWidth = 180;
  const chartHeight = 44;
  const tickCount = series.length * 2 - 1;
  const barWidth = 3;
  const step = tickCount > 1 ? (chartWidth - barWidth) / (tickCount - 1) : 0;

  return (
    <div className="mt-2.5 w-full">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        preserveAspectRatio="none"
        className="h-11 w-full overflow-visible"
        role="img"
        aria-label={label}
      >
        {Array.from({ length: tickCount }).map((_, idx) => {
          const x = idx * step;
          const isDayBar = idx % 2 === 0;

          if (!isDayBar) {
            return (
              <rect
                key={`guide-${idx}`}
                x={x}
                y={chartHeight - 5}
                width={barWidth * 0.72}
                height={5}
                rx={1.2}
                fill="rgba(215, 226, 245, 0.08)"
              />
            );
          }

          const point = series[idx / 2];
          const hasValue = point.value > 0;
          const rawHeight = hasValue
            ? Math.max(8, (point.value / maxVal) * (chartHeight - 2))
            : 5;
          const y = chartHeight - rawHeight;

          return (
            <rect
              key={point.dateKey}
              x={x}
              y={y}
              width={barWidth}
              height={rawHeight}
              rx={1.5}
              fill={hasValue ? accentColor : "rgba(215, 226, 245, 0.16)"}
              fillOpacity={hasValue ? 0.95 : 1}
            />
          );
        })}
      </svg>
      <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium tabular-nums text-[var(--ink-muted)]">
        <span>14d</span>
        <span>7d</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function CircularChevronButton({
  ariaLabel,
  onClick,
  compact = false,
}: {
  ariaLabel: string;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--line-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] active:scale-95 ${
        compact ? "h-6 w-6 sm:h-7 sm:w-7" : "h-7 w-7"
      }`}
    >
      <ChevronRight
        className={
          compact ? "h-3.5 w-3.5 stroke-[2.2] sm:h-4 sm:w-4" : "h-4 w-4 stroke-[2.2]"
        }
      />
    </button>
  );
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function SummaryView({
  profile,
  sessions,
  templates,
  onOpenSettings,
  onOpenTab,
  onSelectDate,
  onLaunchSession,
  onLaunchTemplate,
}: SummaryViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const greeting = useMemo(
    () => getGreeting(profile.displayName, today),
    [profile.displayName, today]
  );

  const userInitial = useMemo(() => {
    const trimmed = profile.displayName.trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : "";
  }, [profile.displayName]);

  const computedRings = useMemo(
    () => computeWeeklyRings(profile, sessions, today),
    [profile, sessions, today]
  );

  const strengthMetric = useMemo(() => {
    const volumeSeries = computeDailySeries(
      "strength_volume_kg",
      sessions,
      14,
      today
    );
    const totalVol = volumeSeries.reduce((acc, d) => acc + d.value, 0);
    if (totalVol > 0) {
      return {
        title: "Strength Volume",
        shortTitle: "Volume",
        unit: "KG",
        total: Math.round(totalVol),
        series: volumeSeries,
        color: "#a8f014",
        isDecimal: false,
      };
    }

    const setsSeries = computeDailySeries("strength_sets", sessions, 14, today);
    const totalSets = setsSeries.reduce((acc, d) => acc + d.value, 0);
    return {
      title: totalSets > 0 ? "Strength Sets" : "Strength Volume",
      shortTitle: totalSets > 0 ? "Sets" : "Volume",
      unit: totalSets > 0 ? "SETS" : "KG",
      total: Math.round(totalSets),
      series: totalSets > 0 ? setsSeries : volumeSeries,
      color: "#a8f014",
      isDecimal: false,
    };
  }, [sessions, today]);

  const cardioMetric = useMemo(() => {
    const series = computeDailySeries("cardio_km", sessions, 14, today);
    const total =
      Math.round(series.reduce((acc, d) => acc + d.value, 0) * 10) / 10;
    return {
      title: "Run Distance",
      unit: "KM",
      total,
      series,
      color: "#1ab8ff",
    };
  }, [sessions, today]);

  const weekData = useMemo(() => {
    const bounds = getWeekBounds(today);
    const typesByDate = new Map<string, Set<SessionType>>();

    for (const session of sessions) {
      let set = typesByDate.get(session.date);
      if (!set) {
        set = new Set<SessionType>();
        typesByDate.set(session.date, set);
      }
      set.add(session.type);
    }

    const startDate = parseDateKeyLocal(bounds.startKey);
    const endDate = parseDateKeyLocal(bounds.endKey);
    const rangeLabel = `${format(startDate, "MMM d")} – ${format(
      endDate,
      startDate.getMonth() === endDate.getMonth() ? "d" : "MMM d"
    )}`;

    const days = bounds.dayKeys.map((dateKey, idx) => {
      const date = parseDateKeyLocal(dateKey);
      const types = Array.from(typesByDate.get(dateKey) ?? []);
      return {
        dateKey,
        initial: WEEKDAY_INITIALS[idx] ?? "",
        dayNumber: date.getDate(),
        types,
        isToday: dateKey === todayKey,
        isFuture: dateKey > todayKey,
      };
    });

    return { rangeLabel, days };
  }, [sessions, today, todayKey]);

  const featuredTemplate = useMemo(() => {
    if (!templates.length) return null;
    return [...templates].sort((a, b) => {
      const aTime = Date.parse(a.lastUsedAt ?? a.updatedAt ?? a.createdAt) || 0;
      const bTime = Date.parse(b.lastUsedAt ?? b.updatedAt ?? b.createdAt) || 0;
      return bTime - aTime;
    })[0];
  }, [templates]);

  const featuredStats = useMemo(() => {
    if (!featuredTemplate) return null;
    const exerciseCount = featuredTemplate.exercises.length;
    const totalSets = featuredTemplate.exercises.reduce(
      (sum, ex) => sum + Math.max(1, ex.targetSets),
      0
    );
    const hasIso = featuredTemplate.exercises.some(
      (ex) => ex.mode === "isometric"
    );
    return { exerciseCount, totalSets, hasIso };
  }, [featuredTemplate]);

  const handleFeaturedAction = () => {
    if (featuredTemplate) {
      onLaunchTemplate(featuredTemplate);
    } else {
      onLaunchSession("strength");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[520px] px-4 pt-5 pb-[calc(98px+env(safe-area-inset-bottom))] lg:max-w-[1040px] lg:px-6 lg:pt-8">
      {/* Header */}
      <header className="mb-4 flex items-end justify-between gap-3 lg:mb-5">
        <div className="min-w-0">
          <p className="truncate font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            {greeting}
          </p>
          <h1 className="mt-0.5 font-display text-[32px] font-extrabold leading-[1.06] tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[34px]">
            Summary
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open profile and ring settings"
          className="liquid-glass-btn h-10 w-10 shrink-0 text-[14px] font-bold text-[var(--ink-primary)]"
        >
          {userInitial ? (
            <span className="font-display">{userInitial}</span>
          ) : (
            <User className="h-[18px] w-[18px] stroke-[2]" />
          )}
        </button>
      </header>

      {/* Responsive Bento Grid */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
        {/* Activity Rings Hero Card */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7"
        >
          <SpotlightCard
            spotlightColor="rgba(250, 17, 79, 0.14)"
            className="h-full p-[18px] sm:p-5"
          >
            {/* Subtle secondary lime ambient wash */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -bottom-16 h-48 w-48 rounded-full opacity-35 blur-3xl"
              style={{ background: "rgba(168, 240, 20, 0.18)" }}
            />

            <div className="relative flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                  Activity Rings
                </h2>
                <span className="rounded-full border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                  This Week
                </span>
              </div>
              <CircularChevronButton
                ariaLabel="View activity trends"
                onClick={() => onOpenTab("trends")}
              />
            </div>

            <div className="relative mt-4 flex items-center gap-5 sm:gap-7">
              <div className="shrink-0">
                <ActivityRings rings={computedRings} size={144} />
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                {computedRings.map((ring) => {
                  const isDecimal = ring.metric === "cardio_km";
                  const displayNum = isDecimal
                    ? Math.round(ring.current * 10) / 10
                    : Math.round(ring.current);
                  const unit = METRIC_UNIT_MAP[ring.metric];

                  return (
                    <div key={`${ring.slot}-${ring.metric}`} className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: ring.color.primary }}
                        />
                        <p className="truncate text-[13px] font-medium leading-tight text-[var(--ink-secondary)]">
                          {ring.meta.shortLabel}
                        </p>
                      </div>
                      <div
                        className="mt-0.5 flex flex-wrap items-baseline gap-x-0.5 font-display tabular-nums leading-none"
                        style={{ color: ring.color.primary }}
                      >
                        <span className="text-[20px] font-bold tracking-[-0.02em] sm:text-[22px]">
                          <NumberFlow
                            value={displayNum}
                            format={
                              isDecimal
                                ? { maximumFractionDigits: 1 }
                                : { maximumFractionDigits: 0 }
                            }
                          />
                        </span>
                        <span className="text-[16px] font-semibold opacity-75 sm:text-[18px]">
                          /{ring.formattedTarget}
                        </span>
                        <span className="ml-0.5 text-[11px] font-bold uppercase tracking-[0.03em]">
                          {unit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </SpotlightCard>
        </m.div>

        {/* 2-Up Compact Metric Cards */}
        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-2 gap-3 lg:col-span-5 lg:grid-cols-1 lg:gap-4"
        >
          {/* Card 1: Strength Volume / Sets */}
          <div className="squircle-card flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="whitespace-nowrap font-display text-[14px] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[15px]">
                  <span className="sm:hidden">{strengthMetric.shortTitle}</span>
                  <span className="hidden sm:inline">{strengthMetric.title}</span>
                </h2>
                <CircularChevronButton
                  ariaLabel="Open strength trends"
                  onClick={() => onOpenTab("trends")}
                  compact
                />
              </div>
              <p className="mt-0.5 text-[12px] font-medium text-[var(--ink-muted)]">
                Last 14 days
              </p>
              <div
                className="mt-2 flex items-baseline gap-0.5 font-display tabular-nums leading-none"
                style={{ color: strengthMetric.color }}
              >
                <span className="text-[24px] font-bold tracking-[-0.025em] sm:text-[27px]">
                  <NumberFlow
                    value={strengthMetric.total}
                    format={{ maximumFractionDigits: 0 }}
                  />
                </span>
                <span className="ml-0.5 text-[12px] font-bold uppercase tracking-[0.03em]">
                  {strengthMetric.unit}
                </span>
              </div>
            </div>

            <VerticalTickChart
              series={strengthMetric.series}
              accentColor={strengthMetric.color}
              label={`${strengthMetric.title} over the last 14 days`}
            />
          </div>

          {/* Card 2: Run Distance */}
          <div className="squircle-card flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="whitespace-nowrap font-display text-[14px] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[15px]">
                  <span className="sm:hidden">Run Dist.</span>
                  <span className="hidden sm:inline">{cardioMetric.title}</span>
                </h2>
                <CircularChevronButton
                  ariaLabel="Open running trends"
                  onClick={() => onOpenTab("trends")}
                  compact
                />
              </div>
              <p className="mt-0.5 text-[12px] font-medium text-[var(--ink-muted)]">
                Last 14 days
              </p>
              <div
                className="mt-2 flex items-baseline gap-0.5 font-display tabular-nums leading-none"
                style={{ color: cardioMetric.color }}
              >
                <span className="text-[24px] font-bold tracking-[-0.025em] sm:text-[27px]">
                  <NumberFlow
                    value={cardioMetric.total}
                    format={{
                      minimumFractionDigits:
                        cardioMetric.total % 1 === 0 ? 0 : 1,
                      maximumFractionDigits: 1,
                    }}
                  />
                </span>
                <span className="ml-0.5 text-[12px] font-bold uppercase tracking-[0.03em]">
                  {cardioMetric.unit}
                </span>
              </div>
            </div>

            <VerticalTickChart
              series={cardioMetric.series}
              accentColor={cardioMetric.color}
              label="Run distance over the last 14 days"
            />
          </div>
        </m.div>

        {/* This Week Strip */}
        <m.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="squircle-card p-4 sm:p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                This Week
              </h2>
              <p className="mt-0.5 text-[12px] font-medium tabular-nums text-[var(--ink-muted)]">
                {weekData.rangeLabel}
              </p>
            </div>
            <CircularChevronButton
              ariaLabel="Open full calendar"
              onClick={() => onOpenTab("calendar")}
            />
          </div>

          <div className="mt-3.5 grid grid-cols-7 gap-1.5 sm:gap-2">
            {weekData.days.map((day) => {
              const hasSessions = day.types.length > 0;
              return (
                <m.button
                  key={day.dateKey}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => onSelectDate(day.dateKey)}
                  className={`flex flex-col items-center justify-between rounded-[18px] px-1 py-2.5 transition-colors ${
                    day.isToday
                      ? "bg-[var(--wash-lime)] ring-1 ring-[var(--lime-active)]/70"
                      : hasSessions
                        ? "bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]"
                        : "bg-[var(--bg-elevated)]/55 hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  <span
                    className={`text-[11px] font-semibold ${
                      day.isToday
                        ? "text-[var(--lime-active)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {day.initial}
                  </span>
                  <span
                    className={`mt-1 font-display text-[15px] font-bold tabular-nums leading-none ${
                      day.isToday
                        ? "text-[var(--ink-primary)]"
                        : day.isFuture
                          ? "text-[var(--ink-muted)]"
                          : "text-[var(--ink-primary)]/90"
                    }`}
                  >
                    {day.dayNumber}
                  </span>
                  <div className="mt-2 flex h-2 items-center justify-center gap-0.5">
                    {hasSessions ? (
                      day.types.slice(0, 4).map((type) => (
                        <span
                          key={type}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: SESSION_COLORS[type].hex }}
                        />
                      ))
                    ) : (
                      <span className="h-1 w-1 rounded-full bg-[var(--ink-muted)]/30" />
                    )}
                  </div>
                </m.button>
              );
            })}
          </div>
        </m.section>

        {/* Animated Featured Action Card (no photos — Spotlight + ShinyText + ambient pulse) */}
        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.44, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5"
        >
          <SpotlightCard
            spotlightColor="rgba(168, 240, 20, 0.18)"
            className="h-full"
          >
            <m.button
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={handleFeaturedAction}
              className="group relative flex h-full w-full items-center justify-between gap-4 overflow-hidden p-5 text-left"
              style={{
                background:
                  "linear-gradient(135deg, rgba(155, 232, 20, 0.11) 0%, rgba(17, 20, 26, 0.08) 58%, rgba(26, 184, 255, 0.07) 100%)",
              }}
            >
              {/* Subtle geometric concentric arcs for kinetic depth */}
              <svg
                aria-hidden="true"
                viewBox="0 0 180 180"
                className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-44 opacity-25 transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
              >
                <circle
                  cx="90"
                  cy="90"
                  r="76"
                  fill="none"
                  stroke="#a8f014"
                  strokeWidth="1.2"
                  strokeOpacity="0.45"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="54"
                  fill="none"
                  stroke="#1eeaef"
                  strokeWidth="1.2"
                  strokeOpacity="0.35"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="32"
                  fill="none"
                  stroke="#fa114f"
                  strokeWidth="1.2"
                  strokeOpacity="0.28"
                />
              </svg>

              <div className="relative z-10 min-w-0 flex-1">
                <span className="inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)]/80 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.09em]">
                  <ShinyText
                    text={featuredTemplate ? "Up Next" : "Ready To Train"}
                    speed={4.2}
                  />
                </span>
                <h2 className="mt-2.5 truncate font-display text-[21px] font-bold leading-tight tracking-[-0.025em] text-[var(--ink-primary)]">
                  {featuredTemplate
                    ? featuredTemplate.name
                    : "Quick Start Strength"}
                </h2>
                <p className="mt-1 truncate text-[13px] font-medium text-[var(--ink-secondary)]">
                  {featuredTemplate && featuredStats
                    ? `${featuredStats.exerciseCount} ${
                        featuredStats.exerciseCount === 1
                          ? "exercise"
                          : "exercises"
                      } · ${featuredStats.totalSets} sets${
                        featuredStats.hasIso ? " · Holds" : ""
                      }`
                    : "Weights · Isometrics · Auto-save"}
                </p>
              </div>

              <span
                className="relative z-10 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--lime-active)] text-[var(--ink-on-neon)] shadow-[0_8px_24px_rgba(168,240,20,0.3)] transition-transform duration-200 group-hover:scale-105 group-active:scale-92"
                aria-hidden="true"
              >
                <Play className="h-5 w-5 translate-x-[1px] fill-current stroke-current" />
              </span>
            </m.button>
          </SpotlightCard>
        </m.div>
      </div>
    </div>
  );
}
