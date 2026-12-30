"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig, m } from "motion/react";

export interface SplashScreenProps {
  onDone: () => void;
  durationMs?: number;
}

const SWEEP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FADE_MS = 200;

const RINGS = [
  { radius: 44, progress: 0.86, stroke: "#fa114f", track: "rgba(250, 17, 79, 0.18)", delay: 0 },
  { radius: 31, progress: 0.72, stroke: "#a8f014", track: "rgba(168, 240, 20, 0.18)", delay: 0.08 },
  { radius: 18, progress: 0.58, stroke: "#1eeaef", track: "rgba(30, 234, 239, 0.18)", delay: 0.16 },
] as const;

export function SplashScreen({
  onDone,
  durationMs = 950,
}: SplashScreenProps) {
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);

  const triggerExit = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    fadeTimerRef.current = window.setTimeout(() => {
      onDone();
    }, FADE_MS);
  }, [onDone]);

  useEffect(() => {
    autoTimerRef.current = window.setTimeout(
      triggerExit,
      Math.max(200, durationMs)
    );
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
    };
  }, [durationMs, triggerExit]);

  return (
    <MotionConfig reducedMotion="user">
      <m.div
        role="button"
        tabIndex={0}
        aria-label="Skip intro"
        onClick={triggerExit}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
            e.preventDefault();
            triggerExit();
          }
        }}
        initial={{ opacity: 1, scale: 1 }}
        animate={
          leaving ? { opacity: 0, scale: 1.03 } : { opacity: 1, scale: 1 }
        }
        transition={{ duration: FADE_MS / 1000, ease: SWEEP_EASE }}
        className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[var(--bg-canvas)] select-none focus:outline-none"
      >
        {/* Subtle ambient ring bloom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-[280px] w-[280px] rounded-full opacity-80 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(168,240,20,0.09) 0%, rgba(250,17,79,0.07) 42%, rgba(30,234,239,0.04) 70%, transparent 100%)",
          }}
        />

        <div className="relative flex flex-col items-center gap-5">
          <m.svg
            width={120}
            height={120}
            viewBox="0 0 112 112"
            fill="none"
            aria-hidden="true"
            initial={{ scale: 0.92, opacity: 0.7 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.55, ease: SWEEP_EASE }}
            className="overflow-visible"
          >
            <g transform="rotate(-90 56 56)">
              {RINGS.map((ring) => {
                const circumference = 2 * Math.PI * ring.radius;
                const targetOffset = circumference * (1 - ring.progress);
                return (
                  <g key={ring.radius}>
                    <circle
                      cx={56}
                      cy={56}
                      r={ring.radius}
                      stroke={ring.track}
                      strokeWidth={10}
                    />
                    <m.circle
                      cx={56}
                      cy={56}
                      r={ring.radius}
                      stroke={ring.stroke}
                      strokeWidth={10}
                      strokeLinecap="round"
                      strokeDasharray={`${circumference} ${circumference}`}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{ strokeDashoffset: targetOffset }}
                      transition={{
                        duration: 0.72,
                        delay: ring.delay,
                        ease: SWEEP_EASE,
                      }}
                    />
                  </g>
                );
              })}
            </g>
          </m.svg>

          <m.span
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.14, ease: SWEEP_EASE }}
            className="font-display text-[36px] font-extrabold leading-none tracking-[-0.045em] text-[var(--ink-primary)]"
          >
            Round
          </m.span>
        </div>
      </m.div>
    </MotionConfig>
  );
}
