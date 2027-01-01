"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

export interface ScrubberPoint {
  id: string;
  dateKey: string;
  dateLabel: string;
  shortLabel: string;
  value: number;
  displayValue: string;
  detail?: string;
}

export interface ScrubberStat {
  label: string;
  value: string;
  accent?: string;
}

export type TimeRangeKey = "1M" | "3M" | "6M" | "1Y" | "ALL";

export const TIME_RANGES: TimeRangeKey[] = ["1M", "3M", "6M", "1Y", "ALL"];

interface HeroScrubberChartProps {
  points: ScrubberPoint[];
  unit: string;
  accentColor: string;
  /** True for metrics like running pace where lower numbers are better/faster */
  invertY?: boolean;
  /** Format numeric average for the dashed baseline label */
  formatAverage: (avg: number) => string;
  /** Format delta text comparing active point to first point in range */
  formatDelta: (active: ScrubberPoint, baseline: ScrubberPoint) => {
    text: string;
    direction: "up" | "down" | "flat";
    isPositive: boolean;
  };
  range: TimeRangeKey;
  onRangeChange: (range: TimeRangeKey) => void;
  stats: [ScrubberStat, ScrubberStat, ScrubberStat];
  emptyMessage: string;
}

interface PlotPoint {
  x: number;
  y: number;
  data: ScrubberPoint;
}

function buildSmoothPath(pts: PlotPoint[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function HeroScrubberChart({
  points,
  unit,
  accentColor,
  invertY = false,
  formatAverage,
  formatDelta,
  range,
  onRangeChange,
  stats,
  emptyMessage,
}: HeroScrubberChartProps) {
  const uid = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const safeActiveIdx =
    points.length === 0
      ? -1
      : scrubIndex !== null && scrubIndex >= 0 && scrubIndex < points.length
      ? scrubIndex
      : points.length - 1;

  const activePoint = safeActiveIdx >= 0 ? points[safeActiveIdx] : null;
  const firstPoint = points.length > 0 ? points[0] : null;

  const HEIGHT = 188;
  const PAD_X = 12;
  const PAD_TOP = 26;
  const PAD_BOTTOM = 24;

  const { plotPoints, avgValue, avgY, linePath, glowAreaPath } = useMemo(() => {
    if (points.length === 0) {
      return {
        plotPoints: [] as PlotPoint[],
        avgValue: 0,
        avgY: HEIGHT / 2,
        linePath: "",
        glowAreaPath: "",
      };
    }

    const vals = points.map((p) => p.value);
    const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);

    if (minVal === maxVal) {
      const pad = Math.max(Math.abs(minVal) * 0.15, 1);
      minVal -= pad;
      maxVal += pad;
    } else {
      const span = maxVal - minVal;
      minVal -= span * 0.12;
      maxVal += span * 0.12;
    }

    const plotW = Math.max(1, width - PAD_X * 2);
    const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;

    const toY = (v: number) => {
      const norm = (v - minVal) / (maxVal - minVal);
      const t = invertY ? norm : 1 - norm;
      return PAD_TOP + t * plotH;
    };

    const plotted: PlotPoint[] = points.map((p, idx) => ({
      x:
        points.length === 1
          ? width / 2
          : PAD_X + (idx / (points.length - 1)) * plotW,
      y: toY(p.value),
      data: p,
    }));

    const path = buildSmoothPath(plotted);
    const area =
      plotted.length >= 2
        ? `${path} L ${plotted[plotted.length - 1].x.toFixed(1)} ${(HEIGHT - PAD_BOTTOM).toFixed(1)} L ${plotted[0].x.toFixed(1)} ${(HEIGHT - PAD_BOTTOM).toFixed(1)} Z`
        : "";

    return {
      plotPoints: plotted,
      avgValue: avg,
      avgY: toY(avg),
      linePath: path,
      glowAreaPath: area,
    };
  }, [points, width, invertY]);

  const selectFromClientX = useCallback(
    (clientX: number) => {
      if (!containerRef.current || plotPoints.length === 0) return;
      const rect = containerRef.current.getBoundingClientRect();
      const relX = clientX - rect.left;
      let nearest = 0;
      let bestDist = Infinity;
      for (let i = 0; i < plotPoints.length; i++) {
        const d = Math.abs(plotPoints[i].x - relX);
        if (d < bestDist) {
          bestDist = d;
          nearest = i;
        }
      }
      setScrubIndex(nearest);
    },
    [plotPoints]
  );

  const delta =
    activePoint && firstPoint
      ? formatDelta(activePoint, firstPoint)
      : null;

  const activePlot =
    safeActiveIdx >= 0 && safeActiveIdx < plotPoints.length
      ? plotPoints[safeActiveIdx]
      : null;

  return (
    <div className="space-y-4">
      {points.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-[20px] bg-[var(--bg-canvas)]/60 px-6 text-center">
          <p className="text-sm text-[var(--ink-muted)]">{emptyMessage}</p>
        </div>
      ) : (
        <>
          {/* Hero Stat Readout */}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-[36px] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-[var(--ink-primary)] sm:text-[42px]">
                  {activePoint?.displayValue}
                </span>
                {unit ? (
                  <span className="font-display text-sm font-semibold text-[var(--ink-muted)]">
                    {unit}
                  </span>
                ) : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
                {delta ? (
                  <span
                    className="tabular-nums"
                    style={{
                      color:
                        delta.direction === "flat"
                          ? "var(--ink-secondary)"
                          : delta.isPositive
                          ? accentColor
                          : "#fa114f",
                    }}
                  >
                    {delta.direction === "up"
                      ? "▲ "
                      : delta.direction === "down"
                      ? "▼ "
                      : "• "}
                    {delta.text}
                  </span>
                ) : null}
                <span className="text-[var(--ink-muted)]">
                  · {activePoint?.dateLabel}
                </span>
              </div>

              {activePoint?.detail ? (
                <p className="mt-1 truncate text-xs text-[var(--ink-secondary)]">
                  {activePoint.detail}
                </p>
              ) : null}
            </div>
          </div>

          {/* Full-Bleed Edge-to-Edge Interactive Scrubber */}
          <div
            ref={containerRef}
            className="relative -mx-2 select-none touch-pan-y cursor-crosshair sm:-mx-3"
            onPointerDown={(e) => {
              setIsScrubbing(true);
              selectFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" || isScrubbing) {
                selectFromClientX(e.clientX);
              }
            }}
            onPointerUp={() => setIsScrubbing(false)}
            onPointerCancel={() => setIsScrubbing(false)}
            onPointerLeave={() => {
              setIsScrubbing(false);
              setScrubIndex(null);
            }}
          >
            <svg
              width={width}
              height={HEIGHT}
              viewBox={`0 0 ${width} ${HEIGHT}`}
              className="block w-full overflow-visible"
              role="img"
              aria-label="Interactive progression trend chart"
            >
              <defs>
                <linearGradient id={`scrubber-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={accentColor} stopOpacity="0.16" />
                  <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
                </linearGradient>
                <filter id={`scrubber-glow-${uid}`} x="-10%" y="-25%" width="120%" height="150%">
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="3.5"
                    floodColor={accentColor}
                    floodOpacity="0.42"
                  />
                </filter>
              </defs>

              {/* Horizontal Average Baseline */}
              <line
                x1={PAD_X}
                y1={avgY}
                x2={width - PAD_X}
                y2={avgY}
                stroke="rgba(215, 226, 245, 0.16)"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <text
                x={width - PAD_X}
                y={Math.max(12, avgY - 6)}
                textAnchor="end"
                fill="#7a8499"
                fontSize="10.5"
                fontWeight="500"
              >
                Avg {formatAverage(avgValue)}
              </text>

              {/* Subtle Vertical Gradient Sheen Under Curve */}
              {glowAreaPath ? (
                <path d={glowAreaPath} fill={`url(#scrubber-fill-${uid})`} />
              ) : null}

              {/* Single-Point Subtle Horizontal Guide */}
              {plotPoints.length === 1 ? (
                <line
                  x1={PAD_X}
                  y1={plotPoints[0].y}
                  x2={width - PAD_X}
                  y2={plotPoints[0].y}
                  stroke={accentColor}
                  strokeOpacity="0.35"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              ) : null}

              {/* Active Vertical Scrubber Hairline */}
              {activePlot ? (
                <line
                  x1={activePlot.x}
                  y1={14}
                  x2={activePlot.x}
                  y2={HEIGHT - PAD_BOTTOM}
                  stroke="rgba(243, 246, 251, 0.24)"
                  strokeWidth="1"
                />
              ) : null}

              {/* Luminous Full-Bleed Curve */}
              {plotPoints.length >= 2 ? (
                <path
                  d={linePath}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter={`url(#scrubber-glow-${uid})`}
                />
              ) : null}

              {/* Active Scrub Node */}
              {activePlot ? (
                <g>
                  <circle
                    cx={activePlot.x}
                    cy={activePlot.y}
                    r="11"
                    fill={accentColor}
                    fillOpacity="0.16"
                  />
                  <circle
                    cx={activePlot.x}
                    cy={activePlot.y}
                    r="5.5"
                    fill={accentColor}
                    stroke="#0b0f17"
                    strokeWidth="2.4"
                  />
                  {/* Floating Scrub Date Indicator */}
                  <text
                    x={Math.min(
                      Math.max(activePlot.x, PAD_X + 26),
                      width - PAD_X - 26
                    )}
                    y={10}
                    textAnchor="middle"
                    fill="#d7e0ee"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {activePlot.data.shortLabel}
                  </text>
                </g>
              ) : null}

              {/* Clean First & Last Date Anchors */}
              {plotPoints.length >= 2 ? (
                <>
                  <text
                    x={PAD_X}
                    y={HEIGHT - 4}
                    textAnchor="start"
                    fill="#7a8499"
                    fontSize="10.5"
                  >
                    {plotPoints[0].data.shortLabel}
                  </text>
                  <text
                    x={width - PAD_X}
                    y={HEIGHT - 4}
                    textAnchor="end"
                    fill="#7a8499"
                    fontSize="10.5"
                  >
                    {plotPoints[plotPoints.length - 1].data.shortLabel}
                  </text>
                </>
              ) : null}
            </svg>
          </div>
        </>
      )}

      {/* Time-Range Selector Row */}
      <div className="flex items-center justify-between gap-1 pt-1">
        {TIME_RANGES.map((key) => {
          const active = range === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setScrubIndex(null);
                onRangeChange(key);
              }}
              className={[
                "flex-1 rounded-full py-1.5 text-xs font-semibold transition active:scale-95",
                active
                  ? "text-[#06080c]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]",
              ].join(" ")}
              style={
                active
                  ? {
                      backgroundColor: accentColor,
                      color: accentColor === "#fa114f" ? "#f3f6fb" : "#06080c",
                    }
                  : undefined
              }
            >
              {key}
            </button>
          );
        })}
      </div>

      {/* 3 Borderless Hairline-Separated Summary Stats */}
      <div className="grid grid-cols-3 divide-x divide-[var(--line-subtle)] border-t border-[var(--line-subtle)] pt-3.5">
        {stats.map((stat) => (
          <div key={stat.label} className="px-2 text-center">
            <p className="text-[11px] font-medium text-[var(--ink-muted)]">
              {stat.label}
            </p>
            <p
              className="font-display mt-0.5 truncate text-base font-bold tabular-nums tracking-[-0.02em] sm:text-lg"
              style={{ color: stat.accent ?? "var(--ink-primary)" }}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
