"use client";

import { useId } from "react";
import { MotionConfig, m } from "motion/react";
import type { computeWeeklyRings } from "@/lib/rings";

export interface ActivityRingsProps {
  rings: ReturnType<typeof computeWeeklyRings>;
  size?: number;
  strokeWidth?: number;
  gap?: number;
  showGlyphs?: boolean;
  className?: string;
}

const SWEEP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Tiny directional chevron glyph positioned at 12 o'clock on each ring.
 * Drawn in deep tinted ink over the bright rounded start cap.
 */
function RingGlyph({
  cx,
  cy,
  strokeWidth,
  slot,
}: {
  cx: number;
  cy: number;
  strokeWidth: number;
  slot: 0 | 1 | 2;
}) {
  const s = Math.max(2.2, strokeWidth * 0.21);
  const stroke = Math.max(1.2, strokeWidth * 0.1);

  if (slot === 1) {
    // Double forward chevron for middle ring
    return (
      <g
        transform={`translate(${cx}, ${cy})`}
        stroke="var(--ink-on-neon, #081004)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity={0.78}
      >
        <path d={`M ${-s * 1.15} ${-s * 0.72} L ${-s * 0.22} 0 L ${-s * 1.15} ${s * 0.72}`} />
        <path d={`M ${s * 0.1} ${-s * 0.72} L ${s * 1.02} 0 L ${s * 0.1} ${s * 0.72}`} />
      </g>
    );
  }

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      stroke="var(--ink-on-neon, #081004)"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      opacity={0.78}
    >
      {slot === 0 ? (
        <path d={`M ${-s * 0.9} 0 L ${s * 0.7} 0 M ${s * 0.05} ${-s * 0.68} L ${s * 0.78} 0 L ${s * 0.05} ${s * 0.68}`} />
      ) : (
        <path d={`M ${-s * 0.55} ${-s * 0.7} L ${s * 0.45} 0 L ${-s * 0.55} ${s * 0.7}`} />
      )}
    </g>
  );
}

export function ActivityRings({
  rings,
  size = 148,
  strokeWidth,
  gap,
  showGlyphs = true,
  className = "",
}: ActivityRingsProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, "");

  const w = strokeWidth ?? Math.round(size * 0.125);
  const g = gap ?? Math.max(2, w * 0.16);
  const pad = Math.max(2, Math.round(w * 0.16));
  const center = size / 2;

  const rOuter = Math.max(4, center - w / 2 - pad);
  const rMid = Math.max(4, rOuter - (w + g));
  const rInner = Math.max(4, rMid - (w + g));
  const radii = [rOuter, rMid, rInner] as const;

  const ariaSummary = rings
    .map(
      (ring) =>
        `${ring.meta.label}: ${ring.formattedCurrent} of ${ring.formattedTarget} ${ring.meta.unit}`
    )
    .join(", ");

  return (
    <MotionConfig reducedMotion="user">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        role="img"
        aria-label={ariaSummary || "Activity rings"}
        className={`shrink-0 overflow-visible ${className}`}
      >
        <defs>
          {rings.map((ring, idx) => (
            <linearGradient
              key={`${uid}-grad-${idx}`}
              id={`${uid}-grad-${idx}`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor={ring.color.start} />
              <stop offset="52%" stopColor={ring.color.primary} />
              <stop offset="100%" stopColor={ring.color.end} />
            </linearGradient>
          ))}
          <filter
            id={`${uid}-overlap-shadow`}
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
          >
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation={Math.max(1.8, w * 0.18)}
              floodColor="rgba(4, 6, 10, 0.72)"
            />
          </filter>
        </defs>

        <g transform={`rotate(-90 ${center} ${center})`}>
          {rings.map((ring, idx) => {
            const radius = radii[idx] ?? rInner;
            const circumference = 2 * Math.PI * radius;
            const clamped = Math.max(0, ring.progress);
            const baseProgress = Math.min(clamped, 1);
            const overflowProgress =
              clamped > 1 ? Math.min(clamped - 1, 1) : 0;

            const baseTargetOffset = circumference * (1 - baseProgress);
            const overflowTargetOffset = circumference * (1 - overflowProgress);
            const delay = idx * 0.08;

            return (
              <g key={ring.slot}>
                {/* Full dimmed background track */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  stroke={ring.color.track}
                  strokeWidth={w}
                />

                {/* Primary progress sweep (0..100%) */}
                {baseProgress > 0.001 ? (
                  <m.circle
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={`url(#${uid}-grad-${idx})`}
                    strokeWidth={w}
                    strokeLinecap="round"
                    strokeDasharray={`${circumference} ${circumference}`}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: baseTargetOffset }}
                    transition={{
                      duration: 0.9,
                      delay,
                      ease: SWEEP_EASE,
                    }}
                  />
                ) : (
                  <circle
                    cx={center + radius}
                    cy={center}
                    r={w / 2}
                    fill={ring.color.primary}
                    opacity={0.45}
                  />
                )}

                {/* Overflow lap (>100%) with head drop shadow */}
                {overflowProgress > 0.002 ? (
                  <m.circle
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={`url(#${uid}-grad-${idx})`}
                    strokeWidth={w}
                    strokeLinecap="round"
                    strokeDasharray={`${circumference} ${circumference}`}
                    filter={`url(#${uid}-overlap-shadow)`}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: overflowTargetOffset }}
                    transition={{
                      duration: 0.72,
                      delay: 0.34 + delay,
                      ease: SWEEP_EASE,
                    }}
                  />
                ) : null}
              </g>
            );
          })}
        </g>

        {/* Subtle 12 o'clock directional glyphs */}
        {showGlyphs && w >= 10
          ? rings.map((ring, idx) => {
              if (ring.progress <= 0.02) return null;
              const radius = radii[idx] ?? rInner;
              return (
                <RingGlyph
                  key={`glyph-${ring.slot}`}
                  cx={center}
                  cy={center - radius}
                  strokeWidth={w}
                  slot={ring.slot}
                />
              );
            })
          : null}
      </svg>
    </MotionConfig>
  );
}
