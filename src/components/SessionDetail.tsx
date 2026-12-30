"use client";

import {
  Dumbbell,
  Heart,
  Shield,
  Swords,
  Trash2,
  Pencil,
  Weight,
  Timer,
  Activity,
  Mountain,
  Footprints,
} from "lucide-react";
import type { RunKind, TrainingSession } from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import {
  bestEpley1RM,
  formatDuration,
  formatDurationSeconds,
  formatPace,
  paceMinPerKm,
  totalVolume,
} from "@/lib/formulas";

interface SessionDetailProps {
  session: TrainingSession;
  onEdit?: (session: TrainingSession) => void;
  onDelete: (id: string) => void;
}

const RUN_KIND_META: Record<RunKind, { label: string; className: string }> = {
  easy: {
    label: "Easy",
    className: "border-emerald-500/25 bg-emerald-500/15 text-emerald-300",
  },
  tempo: {
    label: "Tempo",
    className: "border-amber-500/25 bg-amber-500/15 text-amber-300",
  },
  intervals: {
    label: "Intervals",
    className: "border-rose-500/25 bg-rose-500/15 text-rose-300",
  },
  long: {
    label: "Long",
    className: "border-sky-500/25 bg-sky-500/15 text-sky-300",
  },
  race: {
    label: "Race / TT",
    className: "border-rose-400/35 bg-rose-500/20 text-rose-200",
  },
  recovery: {
    label: "Recovery",
    className: "border-teal-500/25 bg-teal-500/15 text-teal-300",
  },
};

function formatClockDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function SessionDetail({ session, onEdit, onDelete }: SessionDetailProps) {
  const colors = SESSION_COLORS[session.type];

  const Icon =
    session.type === "strength"
      ? Dumbbell
      : session.type === "cardio"
        ? Heart
        : session.type === "grappling"
          ? Shield
          : Swords;

  return (
    <div
      className="rounded-2xl border p-4"
      style={{
        borderColor: `${colors.hex}40`,
        backgroundColor: `${colors.hex}12`,
      }}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full"
            style={{ backgroundColor: `${colors.hex}28` }}
          >
            <Icon className="h-4 w-4" style={{ color: colors.hex }} />
          </span>
          <div>
            <p className="text-sm font-semibold" style={{ color: colors.hex }}>
              {colors.label}
            </p>
            <p className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              {new Date(session.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(session)}
              className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              title="Edit session"
              aria-label="Edit session"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(session.id)}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-red-500/10 hover:text-red-400"
            title="Delete session"
            aria-label="Delete session"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {session.type === "strength" && session.strength && (
        <div className="space-y-3">
          {session.strength.exercises.map((ex) => {
            const isIsometric = ex.mode === "isometric";
            const vol = totalVolume(ex.sets);
            const oneRm = isIsometric ? 0 : bestEpley1RM(ex.sets);
            const totalHoldSeconds = isIsometric
              ? ex.sets.reduce((sum, s) => sum + (s.timeSeconds ?? 0), 0)
              : 0;

            return (
              <div
                key={ex.id}
                className={[
                  "rounded-xl bg-[var(--bg-canvas)]/60 p-3 ring-1",
                  isIsometric ? "ring-amber-500/20" : "ring-[var(--line-subtle)]",
                ].join(" ")}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[var(--ink-primary)]">
                      {ex.name}
                    </p>
                    {isIsometric ? (
                      <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
                        <Timer className="h-2.5 w-2.5" /> Isometric
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] tabular-nums text-[var(--ink-muted)]">
                    {isIsometric ? (
                      <>
                        <span className="flex items-center gap-1 font-semibold text-amber-400">
                          <Timer className="h-3 w-3" />
                          {formatDurationSeconds(totalHoldSeconds)} hold
                        </span>
                        {vol > 0 && <span>{vol.toLocaleString()} kg load</span>}
                      </>
                    ) : (
                      <>
                        <span className="flex items-center gap-0.5">
                          <Weight className="h-3 w-3" />
                          {vol.toLocaleString()} kg vol
                        </span>
                        <span>1RM ≈ {oneRm.toFixed(1)} kg</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  {ex.sets.map((s, i) => (
                    <div
                      key={s.id}
                      className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]"
                    >
                      <span className="w-5 tabular-nums text-[var(--ink-muted)]">#{i + 1}</span>
                      {isIsometric ? (
                        <>
                          <span className="font-medium tabular-nums text-[var(--ink-primary)]">
                            {s.weightKg > 0 ? `${s.weightKg} kg` : "Bodyweight"}
                          </span>
                          <span className="text-[var(--ink-muted)]">·</span>
                          <span className="font-semibold tabular-nums text-amber-300">
                            {s.timeSeconds ?? 0}s hold
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-medium tabular-nums text-[var(--ink-primary)]">
                            {s.weightKg} kg
                          </span>
                          <span className="text-[var(--ink-muted)]">×</span>
                          <span className="tabular-nums">{s.reps ?? 0} reps</span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {session.type === "cardio" && session.cardio && (() => {
        const c = session.cardio;
        const durationText =
          c.durationSeconds && c.durationSeconds > 0
            ? formatClockDuration(c.durationSeconds)
            : formatDuration(c.durationMinutes);
        const durationMinsForPace =
          c.durationSeconds && c.durationSeconds > 0
            ? c.durationSeconds / 60
            : c.durationMinutes;
        const pace =
          c.runMode && c.distanceKm && c.distanceKm > 0
            ? paceMinPerKm(durationMinsForPace, c.distanceKm)
            : 0;
        const runKindMeta = c.runKind ? RUN_KIND_META[c.runKind] : null;
        const hasExtraStats =
          (c.avgHeartRate != null && c.avgHeartRate > 0) ||
          (c.elevationGainM != null && c.elevationGainM > 0) ||
          (c.cadenceSpm != null && c.cadenceSpm > 0);

        return (
          <div className="space-y-2.5 rounded-xl bg-[var(--bg-canvas)]/60 p-3 ring-1 ring-[var(--line-subtle)]">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">{c.cardioType}</p>
              {runKindMeta && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${runKindMeta.className}`}
                >
                  {runKindMeta.label}
                </span>
              )}
              {c.source === "strava" && (
                <span className="rounded-full border border-orange-500/30 bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                  Strava
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
              <span>
                Duration:{" "}
                <strong className="tabular-nums text-[var(--ink-primary)]">
                  {durationText}
                </strong>
              </span>
              {c.runMode && c.distanceKm != null && c.distanceKm > 0 && (
                <>
                  <span>
                    Distance:{" "}
                    <strong className="tabular-nums text-[var(--ink-primary)]">
                      {c.distanceKm} km
                    </strong>
                  </span>
                  {pace > 0 && (
                    <span>
                      Pace:{" "}
                      <strong className="tabular-nums text-emerald-300">
                        {formatPace(pace)} min/km
                      </strong>
                    </span>
                  )}
                </>
              )}
            </div>

            {hasExtraStats && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {c.avgHeartRate != null && c.avgHeartRate > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/60 px-2 py-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    <Activity className="h-3 w-3 text-rose-400" />
                    {Math.round(c.avgHeartRate)} bpm
                  </span>
                )}
                {c.elevationGainM != null && c.elevationGainM > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/60 px-2 py-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    <Mountain className="h-3 w-3 text-sky-400" />
                    {Math.round(c.elevationGainM)} m
                  </span>
                )}
                {c.cadenceSpm != null && c.cadenceSpm > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/60 px-2 py-0.5 text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    <Footprints className="h-3 w-3 text-amber-400" />
                    {Math.round(c.cadenceSpm)} spm
                  </span>
                )}
              </div>
            )}

            {c.splits && c.splits.length > 0 && (
              <div className="space-y-1 border-t border-[var(--line-subtle)] pt-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  Splits
                </p>
                <div className="space-y-1">
                  {c.splits.map((split, idx) => {
                    const splitPace =
                      split.distanceKm && split.distanceKm > 0 && split.durationSeconds > 0
                        ? paceMinPerKm(split.durationSeconds / 60, split.distanceKm)
                        : 0;
                    return (
                      <div
                        key={split.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)]/50 px-2.5 py-1 text-[11px]"
                      >
                        <span className="truncate font-medium text-[var(--ink-secondary)]">
                          {split.label || `Split ${idx + 1}`}
                        </span>
                        <div className="flex shrink-0 items-center gap-2 tabular-nums text-[var(--ink-muted)]">
                          {split.distanceKm != null && split.distanceKm > 0 && (
                            <span>{split.distanceKm} km</span>
                          )}
                          <span className="font-medium text-[var(--ink-primary)]">
                            {formatClockDuration(split.durationSeconds)}
                          </span>
                          {splitPace > 0 && (
                            <span className="text-emerald-400">
                              {formatPace(splitPace)}/km
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {c.notes && (
              <p className="text-xs italic text-[var(--ink-muted)]">{c.notes}</p>
            )}
          </div>
        );
      })()}

      {(session.type === "grappling" || session.type === "striking") &&
        session.combat && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--ink-muted)]">Felt</span>
              <div className="flex gap-0.5">
                {Array.from({ length: 10 }, (_, i) => (
                  <span
                    key={i}
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        i < session.combat!.feltRating
                          ? colors.hex
                          : "var(--bg-hover)",
                    }}
                  />
                ))}
              </div>
              <span className="text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                {session.combat.feltRating}/10
              </span>
            </div>
            {session.combat.learned && (
              <div className="rounded-xl bg-[var(--bg-canvas)]/60 p-3 ring-1 ring-[var(--line-subtle)]">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  What I learned
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {session.combat.learned}
                </p>
              </div>
            )}
            {session.combat.improvements && (
              <div className="rounded-xl bg-[var(--bg-canvas)]/60 p-3 ring-1 ring-[var(--line-subtle)]">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  Focus points
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {session.combat.improvements}
                </p>
              </div>
            )}
          </div>
        )}
    </div>
  );
}
