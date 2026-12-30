"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, m } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  ExternalLink,
  Minus,
  Plus,
  Route,
} from "lucide-react";
import {
  RING_COLORS,
  RING_METRIC_META,
  formatMetricValue,
  normalizeUserProfile,
  type ComputedRing,
} from "@/lib/rings";
import type { RingConfig, RingMetricId, UserProfile } from "@/lib/types";
import { ActivityRings } from "./ActivityRings";
import { RingMetricSelect } from "./RingMetricSelect";
import { RoundLogo } from "./RoundLogo";

export interface OnboardingFlowProps {
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile) => void;
  onOpenAuth: () => void;
  userEmail?: string | null;
}

interface StravaStatus {
  configured: boolean;
  connected: boolean;
  athleteName: string | null;
}

const PREVIEW_PROGRESS = [0.72, 0.58, 0.45] as const;
const STEP_COUNT = 3;

export function OnboardingFlow({
  initialProfile,
  onComplete,
  onOpenAuth,
  userEmail,
}: OnboardingFlowProps) {
  const normalizedInitial = useMemo(
    () => normalizeUserProfile(initialProfile),
    [initialProfile]
  );

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [displayName, setDisplayName] = useState(normalizedInitial.displayName);
  const [rings, setRings] = useState<[RingConfig, RingConfig, RingConfig]>(
    normalizedInitial.rings
  );
  const [strava, setStrava] = useState<StravaStatus | null>(null);
  const [stravaLoading, setStravaLoading] = useState(false);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    fetch("/api/strava/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StravaStatus | null) => {
        if (cancelled) return;
        setStrava(
          data ?? { configured: false, connected: false, athleteName: null }
        );
        setStravaLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setStrava({ configured: false, connected: false, athleteName: null });
        setStravaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  const previewRings: ComputedRing[] = useMemo(() => {
    return ([0, 1, 2] as const).map((slot) => {
      const cfg = rings[slot];
      const meta = RING_METRIC_META[cfg.id];
      const progress = PREVIEW_PROGRESS[slot];
      const current = cfg.target * progress;
      return {
        slot,
        metric: cfg.id,
        meta,
        color: RING_COLORS[slot],
        current,
        target: cfg.target,
        progress,
        formattedCurrent: formatMetricValue(cfg.id, current),
        formattedTarget: formatMetricValue(cfg.id, cfg.target),
      };
    });
  }, [rings]);

  const goToStep = (next: number) => {
    setDirection(next > step ? 1 : -1);
    if (next === 2 && !strava) {
      setStravaLoading(true);
    }
    setStep(next);
  };

  const updateRingMetric = (slot: 0 | 1 | 2, metricId: RingMetricId) => {
    const meta = RING_METRIC_META[metricId];
    setRings((prev) => {
      const next = [...prev] as [RingConfig, RingConfig, RingConfig];
      next[slot] = { id: metricId, target: meta.defaultTarget };
      return next;
    });
  };

  const updateRingTarget = (slot: 0 | 1 | 2, rawValue: number) => {
    setRings((prev) => {
      const meta = RING_METRIC_META[prev[slot].id];
      const clamped = Number.isFinite(rawValue)
        ? Math.min(meta.max, Math.max(meta.min, Math.round(rawValue * 10) / 10))
        : meta.defaultTarget;
      const next = [...prev] as [RingConfig, RingConfig, RingConfig];
      next[slot] = { ...prev[slot], target: clamped };
      return next;
    });
  };

  const nudgeRingTarget = (slot: 0 | 1 | 2, delta: number) => {
    const current = rings[slot];
    const meta = RING_METRIC_META[current.id];
    updateRingTarget(slot, current.target + delta * meta.step);
  };

  const handleComplete = () => {
    const finalProfile = normalizeUserProfile({
      displayName: displayName.trim(),
      rings,
      onboardingCompleted: true,
    });
    onComplete(finalProfile);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-[100dvh] w-full flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        {/* Top chrome bar */}
        <header className="mx-auto flex w-full max-w-[480px] items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))] pb-3">
          <div className="flex h-[40px] w-[40px] items-center justify-center">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                aria-label="Previous step"
                className="liquid-glass-btn h-[40px] w-[40px]"
              >
                <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2.2} />
              </button>
            ) : null}
          </div>

          <div
            className="flex items-center gap-1.5"
            aria-label={`Step ${step + 1} of ${STEP_COUNT}`}
          >
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className="relative h-[5px] w-[24px] overflow-hidden rounded-full bg-[var(--line-strong)]"
              >
                <m.span
                  initial={false}
                  animate={{
                    scaleX: idx <= step ? 1 : 0,
                    opacity: idx === step ? 1 : idx < step ? 0.65 : 0,
                  }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 origin-left rounded-full bg-[var(--lime-active)]"
                />
              </span>
            ))}
          </div>

          <span className="w-[40px] text-right text-[12px] font-semibold tabular-nums text-[var(--ink-muted)]">
            {step + 1}/{STEP_COUNT}
          </span>
        </header>

        {/* Step body */}
        <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
          <AnimatePresence mode="wait" custom={direction}>
            {step === 0 ? (
              <m.section
                key="onboarding-step-0"
                initial={{ opacity: 0, x: direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -24 }}
                transition={{ type: "spring", stiffness: 360, damping: 32 }}
                className="flex flex-1 flex-col justify-between pt-8 md:justify-center md:pt-4"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="relative mb-7 flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute h-[180px] w-[180px] rounded-full blur-3xl"
                      style={{
                        background:
                          "radial-gradient(circle, rgba(168,240,20,0.12) 0%, rgba(250,17,79,0.08) 50%, transparent 100%)",
                      }}
                    />
                    <RoundLogo size={88} className="relative" />
                  </div>

                  <h1 className="font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.035em] text-[var(--ink-primary)]">
                    Welcome to Round
                  </h1>
                  <p className="mt-3 max-w-[320px] text-[15px] leading-[1.5] text-[var(--ink-secondary)]">
                    Log strength, conditioning, and fight work in one focused
                    place.
                  </p>

                  <div className="mt-10 w-full text-left">
                    <label
                      htmlFor="onboarding-display-name"
                      className="mb-2 block px-1 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-secondary)]"
                    >
                      What should we call you?
                    </label>
                    <input
                      id="onboarding-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          goToStep(1);
                        }
                      }}
                      placeholder="Your name"
                      autoComplete="given-name"
                      maxLength={40}
                      className="h-[54px] w-full rounded-[18px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-4 text-[16px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--lime-active)]/60 focus:outline-none"
                    />
                    <p className="mt-2 px-1 text-[12px] text-[var(--ink-muted)]">
                      Optional. Used only for your daily greeting.
                    </p>
                  </div>
                </div>

                <div className="pt-8 md:mt-10 md:pt-0">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--lime-active)] text-[16px] font-bold tracking-[-0.01em] text-[var(--ink-on-neon)] transition-transform duration-150 hover:bg-[var(--lime-hover)] active:scale-[0.98]"
                  >
                    <span>Continue</span>
                    <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
                  </button>
                </div>
              </m.section>
            ) : null}

            {step === 1 ? (
              <m.section
                key="onboarding-step-1"
                initial={{ opacity: 0, x: direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -24 }}
                transition={{ type: "spring", stiffness: 360, damping: 32 }}
                className="flex flex-1 flex-col justify-between pt-3 md:justify-center md:pt-2"
              >
                <div>
                  <h1 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-[var(--ink-primary)]">
                    Your 3 weekly rings
                  </h1>
                  <p className="mt-1.5 text-[14px] leading-[1.45] text-[var(--ink-secondary)]">
                    Pick the three targets you want to close each week. You can
                    change them anytime.
                  </p>

                  {/* Live preview card */}
                  <div className="squircle-card mt-5 flex items-center gap-5 p-4">
                    <ActivityRings rings={previewRings} size={126} />
                    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                      {previewRings.map((ring) => (
                        <div key={ring.slot} className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: ring.color.primary }}
                            />
                            <span className="truncate">{ring.meta.shortLabel}</span>
                          </div>
                          <div className="mt-0.5 flex items-baseline gap-1 tabular-nums">
                            <span
                              className="font-display text-[17px] font-bold leading-none tracking-[-0.02em]"
                              style={{ color: ring.color.primary }}
                            >
                              {ring.formattedCurrent}/{ring.formattedTarget}
                            </span>
                            <span
                              className="text-[10px] font-bold uppercase tracking-[0.02em]"
                              style={{ color: ring.color.primary }}
                            >
                              {ring.meta.unit}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Ring slot controls */}
                  <div className="mt-4 flex flex-col gap-2.5">
                    {([0, 1, 2] as const).map((slot) => {
                      const config = rings[slot];
                      const meta = RING_METRIC_META[config.id];
                      const color = RING_COLORS[slot];
                      const slotLabel =
                        slot === 0 ? "Outer" : slot === 1 ? "Middle" : "Inner";

                      return (
                        <div
                          key={slot}
                          className="rounded-[22px] border border-[var(--line-subtle)] bg-[var(--bg-card)] p-3.5"
                        >
                          <div className="mb-2 flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: color.primary }}
                            />
                            <span className="text-[12px] font-bold uppercase tracking-[0.04em] text-[var(--ink-secondary)]">
                              {slotLabel} Ring
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <RingMetricSelect
                              value={config.id}
                              onChange={(next) => updateRingMetric(slot, next)}
                              ariaLabel={`${slotLabel} ring metric`}
                              accentColor={color.primary}
                              size="md"
                            />

                            <div className="flex h-[42px] shrink-0 items-center rounded-[14px] bg-[var(--bg-elevated)] p-1">
                              <button
                                type="button"
                                onClick={() => nudgeRingTarget(slot, -1)}
                                aria-label={`Decrease ${slotLabel} ring target`}
                                className="flex h-[34px] w-[32px] items-center justify-center rounded-[10px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                              >
                                <Minus className="h-3.5 w-3.5" strokeWidth={2.4} />
                              </button>
                              <input
                                type="number"
                                aria-label={`${slotLabel} ring target`}
                                value={config.target}
                                min={meta.min}
                                max={meta.max}
                                step={meta.step}
                                onChange={(e) =>
                                  updateRingTarget(slot, Number(e.target.value))
                                }
                                className="w-[48px] bg-transparent text-center text-[14px] font-bold tabular-nums text-[var(--ink-primary)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => nudgeRingTarget(slot, 1)}
                                aria-label={`Increase ${slotLabel} ring target`}
                                className="flex h-[34px] w-[32px] items-center justify-center rounded-[10px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                              >
                                <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-6 md:mt-8 md:pt-0">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--lime-active)] text-[16px] font-bold tracking-[-0.01em] text-[var(--ink-on-neon)] transition-transform duration-150 hover:bg-[var(--lime-hover)] active:scale-[0.98]"
                  >
                    <span>Continue</span>
                    <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
                  </button>
                </div>
              </m.section>
            ) : null}

            {step === 2 ? (
              <m.section
                key="onboarding-step-2"
                initial={{ opacity: 0, x: direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -24 }}
                transition={{ type: "spring", stiffness: 360, damping: 32 }}
                className="flex flex-1 flex-col justify-between pt-4 md:justify-center md:pt-4"
              >
                <div>
                  <h1 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-[var(--ink-primary)]">
                    Sync &amp; Strava
                  </h1>
                  <p className="mt-1.5 text-[14px] leading-[1.45] text-[var(--ink-secondary)]">
                    Optional. Round works right away on this device even if you
                    skip both.
                  </p>

                  <div className="mt-6 flex flex-col gap-3">
                    {/* Cloud Sync card */}
                    <div className="squircle-card p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[14px] bg-[var(--wash-cyan)] text-[var(--cat-cardio)]">
                            <Cloud className="h-[19px] w-[19px]" strokeWidth={2.2} />
                          </span>
                          <div className="min-w-0">
                            <h2 className="font-display text-[16px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
                              Cloud Sync
                            </h2>
                            <p className="mt-0.5 truncate text-[13px] text-[var(--ink-secondary)]">
                              {userEmail
                                ? `Signed in as ${userEmail}`
                                : "Back up sessions across devices."}
                            </p>
                          </div>
                        </div>

                        {userEmail ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--wash-lime)] px-2.5 py-1 text-[11px] font-bold text-[var(--lime-active)]">
                            <Check className="h-3 w-3" strokeWidth={2.8} />
                            Synced
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={onOpenAuth}
                            className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                          >
                            Sign In
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Strava card */}
                    <div className="squircle-card p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[14px] bg-[var(--wash-coral)] text-[var(--ring-move)]">
                            <Route className="h-[19px] w-[19px]" strokeWidth={2.2} />
                          </span>
                          <div className="min-w-0">
                            <h2 className="font-display text-[16px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
                              Strava Runs
                            </h2>
                            <p className="mt-0.5 text-[13px] leading-[1.4] text-[var(--ink-secondary)]">
                              {stravaLoading
                                ? "Checking connection status..."
                                : strava?.connected
                                  ? strava.athleteName
                                    ? `Connected as ${strava.athleteName}`
                                    : "Connected and ready to import."
                                  : strava?.configured
                                    ? "Import runs, distance, and heart rate."
                                    : "Not configured on this server yet. You can add Strava keys later to import runs."}
                            </p>
                          </div>
                        </div>

                        {strava?.connected ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--wash-lime)] px-2.5 py-1 text-[11px] font-bold text-[var(--lime-active)]">
                            <Check className="h-3 w-3" strokeWidth={2.8} />
                            Linked
                          </span>
                        ) : strava?.configured ? (
                          <a
                            href="/api/strava/auth"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fc5200] px-3.5 py-1.5 text-[13px] font-semibold text-[#f5f7fa] transition-opacity hover:opacity-90"
                          >
                            <span>Connect</span>
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.2} />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-8 md:mt-10 md:pt-0">
                  <button
                    type="button"
                    onClick={handleComplete}
                    className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--lime-active)] text-[16px] font-bold tracking-[-0.01em] text-[var(--ink-on-neon)] transition-transform duration-150 hover:bg-[var(--lime-hover)] active:scale-[0.98]"
                  >
                    <span>Start Training</span>
                    <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
                  </button>
                </div>
              </m.section>
            ) : null}
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}
