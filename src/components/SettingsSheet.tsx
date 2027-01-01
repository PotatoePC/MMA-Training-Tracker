"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, m } from "motion/react";
import {
  Check,
  Cloud,
  ExternalLink,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Trash2,
  X,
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

export interface SettingsSheetProps {
  isOpen: boolean;
  profile: UserProfile;
  userEmail?: string | null;
  syncStatus: "synced" | "syncing" | "guest";
  onClose: () => void;
  onSaveProfile: (profile: UserProfile) => void;
  onOpenAuth: () => void;
  onSyncNow?: () => Promise<boolean>;
  onReplayOnboarding: () => void;
  onResetData: () => void;
}

interface StravaStatus {
  configured: boolean;
  connected: boolean;
  athleteName: string | null;
}

const PREVIEW_PROGRESS = [0.76, 0.62, 0.48] as const;

interface SheetContentProps {
  profile: UserProfile;
  userEmail?: string | null;
  syncStatus: "synced" | "syncing" | "guest";
  onClose: () => void;
  onSaveProfile: (profile: UserProfile) => void;
  onOpenAuth: () => void;
  onSyncNow?: () => Promise<boolean>;
  onReplayOnboarding: () => void;
  onResetData: () => void;
}

function SettingsSheetContent({
  profile,
  userEmail,
  syncStatus,
  onClose,
  onSaveProfile,
  onOpenAuth,
  onSyncNow,
  onReplayOnboarding,
  onResetData,
}: SheetContentProps) {
  const initial = useMemo(() => normalizeUserProfile(profile), [profile]);
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [rings, setRings] = useState<[RingConfig, RingConfig, RingConfig]>(
    initial.rings
  );
  const [strava, setStrava] = useState<StravaStatus | null>(null);
  const [stravaBusy, setStravaBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/strava/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StravaStatus | null) => {
        if (cancelled) return;
        setStrava(
          data ?? { configured: false, connected: false, athleteName: null }
        );
      })
      .catch(() => {
        if (cancelled) return;
        setStrava({ configured: false, connected: false, athleteName: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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

  const handleSave = () => {
    onSaveProfile(
      normalizeUserProfile({
        displayName: displayName.trim(),
        rings,
        onboardingCompleted: profile.onboardingCompleted,
      })
    );
    onClose();
  };

  const handleDisconnectStrava = async () => {
    setStravaBusy(true);
    try {
      const res = await fetch("/api/strava/disconnect", { method: "POST" });
      if (res.ok) {
        setStrava((prev) =>
          prev
            ? { ...prev, connected: false, athleteName: null }
            : { configured: true, connected: false, athleteName: null }
        );
      }
    } finally {
      setStravaBusy(false);
    }
  };

  const syncLabel =
    syncStatus === "synced"
      ? "Synced"
      : syncStatus === "syncing"
        ? "Syncing..."
        : "Guest · Local";

  const syncBadgeClass =
    syncStatus === "synced"
      ? "bg-[var(--wash-lime)] text-[var(--lime-active)]"
      : syncStatus === "syncing"
        ? "bg-[var(--wash-cyan)] text-[var(--cat-cardio)]"
        : "bg-[var(--bg-elevated)] text-[var(--ink-secondary)]";

  return (
    <m.aside
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      initial={{ x: "100%", opacity: 0.92 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: "100%", opacity: 0.9 }}
      transition={{ type: "spring", stiffness: 360, damping: 34 }}
      className="fixed right-0 bottom-0 z-50 flex h-[92dvh] w-full flex-col rounded-t-[28px] border border-[var(--line-subtle)] bg-[#0d1016]/95 shadow-[0_24px_64px_rgba(3,5,10,0.72)] backdrop-blur-2xl sm:top-0 sm:h-[100dvh] sm:max-w-[440px] sm:rounded-l-[28px] sm:rounded-tr-none"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--line-subtle)] px-5 py-4">
        <h2 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]">
          Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="liquid-glass-btn h-[38px] w-[38px]"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={2.2} />
        </button>
      </div>

      {/* Scrollable body */}
      <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {/* Display Name */}
        <section>
          <label
            htmlFor="settings-display-name"
            className="mb-2 block text-[12px] font-bold uppercase tracking-[0.04em] text-[var(--ink-secondary)]"
          >
            Display Name
          </label>
          <input
            id="settings-display-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            maxLength={40}
            className="h-[46px] w-full rounded-[16px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3.5 text-[15px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--lime-active)]/60 focus:outline-none"
          />
        </section>

        {/* Activity Rings Editor */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
              Activity Rings
            </h3>
            <span className="text-[11px] font-medium text-[var(--ink-muted)]">
              Weekly targets
            </span>
          </div>

          <div className="squircle-card mb-3.5 flex items-center justify-start gap-6 px-5 py-4">
            <ActivityRings rings={previewRings} size={108} />
            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              {previewRings.map((ring) => (
                <div key={ring.slot} className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-secondary)]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: ring.color.primary }}
                    />
                    <span className="truncate">{ring.meta.shortLabel}</span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1 pl-3.5 tabular-nums">
                    <span
                      className="font-display text-[17px] font-bold leading-none tracking-[-0.02em]"
                      style={{ color: ring.color.primary }}
                    >
                      {ring.formattedTarget}
                    </span>
                    <span
                      className="text-[10px] font-bold uppercase tracking-[0.03em]"
                      style={{ color: ring.color.primary }}
                    >
                      {ring.meta.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {([0, 1, 2] as const).map((slot) => {
              const config = rings[slot];
              const meta = RING_METRIC_META[config.id];
              const color = RING_COLORS[slot];
              const slotLabel =
                slot === 0 ? "Outer" : slot === 1 ? "Middle" : "Inner";

              return (
                <div
                  key={slot}
                  className="rounded-[20px] border border-[var(--line-subtle)] bg-[var(--bg-card)] px-4 py-3.5"
                >
                  <div className="mb-2.5 flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color.primary }}
                    />
                    <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                      {slotLabel} Ring
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <RingMetricSelect
                      value={config.id}
                      onChange={(next) => updateRingMetric(slot, next)}
                      ariaLabel={`${slotLabel} ring metric`}
                      accentColor={color.primary}
                      size="sm"
                    />

                    <div className="flex h-[40px] shrink-0 items-center rounded-[12px] bg-[var(--bg-elevated)] p-1">
                      <button
                        type="button"
                        onClick={() => nudgeRingTarget(slot, -1)}
                        aria-label={`Decrease ${slotLabel} ring target`}
                        className="flex h-[32px] w-[32px] items-center justify-center rounded-[9px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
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
                        className="w-[46px] bg-transparent text-center text-[14px] font-bold tabular-nums text-[var(--ink-primary)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => nudgeRingTarget(slot, 1)}
                        aria-label={`Increase ${slotLabel} ring target`}
                        className="flex h-[32px] w-[32px] items-center justify-center rounded-[9px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cloud Sync */}
        <section className="squircle-card space-y-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[12px] bg-[var(--wash-cyan)] text-[var(--cat-cardio)]">
                <Cloud className="h-[17px] w-[17px]" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-[15px] font-bold text-[var(--ink-primary)]">
                    Cloud Sync
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.03em] ${syncBadgeClass}`}
                  >
                    {syncLabel}
                  </span>
                </div>
                <p className="truncate text-[12px] text-[var(--ink-secondary)]">
                  {userEmail ?? "Stored on this device only"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {userEmail && onSyncNow ? (
                <button
                  type="button"
                  disabled={syncStatus === "syncing"}
                  onClick={() => void onSyncNow()}
                  aria-label="Sync local data with cloud now"
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--wash-lime)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--lime-active)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${syncStatus === "syncing" ? "animate-spin" : ""}`}
                    strokeWidth={2.4}
                  />
                  <span>Sync</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenAuth}
                className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                {userEmail ? "Manage" : "Sign In"}
              </button>
            </div>
          </div>

          <div className="h-px bg-[var(--line-subtle)]" />

          {/* Strava row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[12px] bg-[var(--wash-coral)] text-[var(--ring-move)]">
                <Route className="h-[17px] w-[17px]" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-[15px] font-bold text-[var(--ink-primary)]">
                    Strava
                  </span>
                  {strava?.connected ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--wash-lime)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--lime-active)]">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      Linked
                    </span>
                  ) : null}
                </div>
                <p className="text-[12px] leading-[1.35] text-[var(--ink-secondary)]">
                  {strava === null
                    ? "Checking status..."
                    : strava.connected
                      ? strava.athleteName ?? "Connected for run imports"
                      : strava.configured
                        ? "Ready to connect"
                        : "Upload screenshots inside Outdoor Run"}
                </p>
              </div>
            </div>

            {strava?.connected ? (
              <button
                type="button"
                disabled={stravaBusy}
                onClick={handleDisconnectStrava}
                className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                {stravaBusy ? "..." : "Disconnect"}
              </button>
            ) : strava?.configured ? (
              <a
                href="/api/strava/auth"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fc5200] px-3 py-1.5 text-[12px] font-semibold text-[#f5f7fa] transition-opacity hover:opacity-90"
              >
                <span>Connect</span>
                <ExternalLink className="h-3 w-3" strokeWidth={2.2} />
              </a>
            ) : null}
          </div>
        </section>

        {/* Actions */}
        <section className="space-y-2.5 pb-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onReplayOnboarding();
            }}
            className="flex h-[48px] w-full items-center justify-between rounded-[18px] border border-[var(--line-subtle)] bg-[var(--bg-card)] px-4 text-[14px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <span className="flex items-center gap-2.5">
              <RotateCcw
                className="h-[16px] w-[16px] text-[var(--ink-secondary)]"
                strokeWidth={2.2}
              />
              Replay Onboarding
            </span>
          </button>

          {confirmReset ? (
            <div className="rounded-[18px] border border-[var(--ring-move)]/35 bg-[var(--wash-coral)] p-3.5">
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                Clear all logged sessions and templates?
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                This action cannot be undone.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-[38px] flex-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg-elevated)] text-[13px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetData();
                    onClose();
                  }}
                  className="h-[38px] flex-1 rounded-full bg-[var(--ring-move)] text-[13px] font-bold text-[#f5f7fa] transition-opacity hover:opacity-90"
                >
                  Confirm Clear
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex h-[48px] w-full items-center gap-2.5 rounded-[18px] border border-[var(--ring-move)]/25 bg-[var(--wash-coral)] px-4 text-[14px] font-semibold text-[#ff6b8a] transition-colors hover:border-[var(--ring-move)]/45"
            >
              <Trash2 className="h-[16px] w-[16px]" strokeWidth={2.2} />
              Clear All Data
            </button>
          )}
        </section>
      </div>

      {/* Footer Save CTA */}
      <div className="shrink-0 border-t border-[var(--line-subtle)] px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={handleSave}
          className="flex h-[50px] w-full items-center justify-center rounded-full bg-[var(--lime-active)] text-[15px] font-bold tracking-[-0.01em] text-[var(--ink-on-neon)] transition-transform duration-150 hover:bg-[var(--lime-hover)] active:scale-[0.98]"
        >
          Save Changes
        </button>
      </div>
    </m.aside>
  );
}

export function SettingsSheet(props: SettingsSheetProps) {
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {props.isOpen ? (
          <div className="fixed inset-0 z-50" key="settings-sheet-layer">
            <m.button
              type="button"
              aria-label="Dismiss settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={props.onClose}
              className="fixed inset-0 bg-[#05070b]/75 backdrop-blur-sm"
            />
            <SettingsSheetContent
              profile={props.profile}
              userEmail={props.userEmail}
              syncStatus={props.syncStatus}
              onClose={props.onClose}
              onSaveProfile={props.onSaveProfile}
              onOpenAuth={props.onOpenAuth}
              onSyncNow={props.onSyncNow}
              onReplayOnboarding={props.onReplayOnboarding}
              onResetData={props.onResetData}
            />
          </div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}
