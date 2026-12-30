"use client";

import { useMemo, useState } from "react";
import {
  Sparkles,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  RotateCcw,
  Calculator,
  Check,
} from "lucide-react";
import type { ExerciseMode, TrainingSession } from "@/lib/types";
import { getExerciseHistorySeries } from "@/lib/history";
import {
  getRelatedHistorySummary,
  predictWeightForTargetReps,
  type AiProvider,
  type ExercisePrediction,
} from "@/lib/predictor";

const TARGET_REP_OPTIONS = [3, 5, 6, 8, 10, 12];

interface PredictionPanelProps {
  prediction: ExercisePrediction;
  mode: ExerciseMode;
  sessions: TrainingSession[];
  targetDate: string;
  onApply: (values: {
    weightKg: number;
    reps?: number;
    timeSeconds?: number;
  }) => void;
}

const PHASE_LABELS: Record<ExercisePrediction["phase"], string> = {
  fresh: "Fatigued",
  prime: "Prime",
  recovery: "Recovered",
  maintenance: "Ready",
  mild_detrain: "Rusty",
  extended_break: "Long break",
  new: "New",
};

function providerLabel(provider?: AiProvider): string {
  if (provider === "gemini") return "Gemini";
  if (provider === "deepseek") return "DeepSeek";
  return "AI";
}

export function PredictionPanel({
  prediction,
  mode,
  sessions,
  targetDate,
  onApply,
}: PredictionPanelProps) {
  const isIso = mode === "isometric";
  const [expanded, setExpanded] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [appliedFlash, setAppliedFlash] = useState(false);
  const [aiOverride, setAiOverride] = useState<{
    key: string;
    prediction: ExercisePrediction;
  } | null>(null);

  const currentKey = `${prediction.exerciseName}|${mode}|${targetDate}|${prediction.headline}|${prediction.lastDate ?? "none"}`;
  const activePrediction =
    aiOverride && aiOverride.key === currentKey
      ? aiOverride.prediction
      : prediction;

  const repTargets = useMemo(() => {
    if (isIso || !activePrediction.projected1RM || activePrediction.projected1RM <= 0) {
      return [];
    }
    const hint =
      activePrediction.suggestedWeightKg > 0
        ? activePrediction.suggestedWeightKg
        : undefined;
    return TARGET_REP_OPTIONS.map((reps) => ({
      reps,
      weightKg: predictWeightForTargetReps(
        activePrediction.projected1RM!,
        reps,
        hint
      ),
    }));
  }, [isIso, activePrediction.projected1RM, activePrediction.suggestedWeightKg]);

  const canApplyTarget =
    activePrediction.hasHistory ||
    (isIso && (activePrediction.suggestedTimeSeconds ?? 0) > 0) ||
    (!isIso && activePrediction.suggestedWeightKg > 0);

  const handleApply = (values: {
    weightKg: number;
    reps?: number;
    timeSeconds?: number;
  }) => {
    onApply(values);
    setAppliedFlash(true);
    window.setTimeout(() => setAppliedFlash(false), 1200);
  };

  const handleAskAi = async () => {
    if (loadingAi) return;
    setLoadingAi(true);
    setAiMessage(null);

    try {
      const directSeries = getExerciseHistorySeries(
        prediction.exerciseName,
        sessions,
        targetDate
      )
        .slice(-6)
        .map((entry) => ({
          date: entry.date,
          mode: entry.mode ?? mode,
          best1RM: entry.best1RM,
          sets: entry.sets.map((s) => ({
            weightKg: s.weightKg,
            reps: s.reps,
            timeSeconds: s.timeSeconds,
          })),
        }));

      const relatedHistory = getRelatedHistorySummary(
        prediction.exerciseName,
        sessions,
        targetDate,
        prediction.lastDate
      );

      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseName: prediction.exerciseName,
          mode,
          targetDate,
          directHistory: directSeries,
          relatedHistory,
          baselinePrediction: prediction,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        message?: string;
        prediction?: ExercisePrediction;
        provider?: AiProvider;
      };

      if (data.error === "not_configured") {
        setAiMessage(
          "No AI key configured. Add GEMINI_API_KEY or DEEPSEEK_API_KEY to .env.local to enable AI coaching."
        );
        return;
      }

      if (!res.ok || !data.prediction) {
        setAiMessage(
          data.message || "AI coach is unavailable right now — using local prediction."
        );
        return;
      }

      setAiOverride({ key: currentKey, prediction: data.prediction });
    } catch {
      setAiMessage("Network error — using local prediction.");
    } finally {
      setLoadingAi(false);
    }
  };

  const theme = isIso
    ? {
        surface: "bg-amber-500/[0.06] border-amber-500/20",
        label: "text-amber-300",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/25",
        button: "bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/30",
        pill: "bg-[var(--bg-elevated)] hover:bg-amber-500/20 hover:border-amber-500/35 text-[var(--ink-primary)] border-[var(--line-strong)]",
        pillSub: "text-amber-300/90",
        divider: "border-amber-500/15",
      }
    : {
        surface: "bg-sky-500/[0.06] border-sky-500/20",
        label: "text-sky-300",
        badge: "bg-sky-500/15 text-sky-300 border-sky-500/25",
        button: "bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-500/30",
        pill: "bg-[var(--bg-elevated)] hover:bg-sky-500/20 hover:border-sky-500/35 text-[var(--ink-primary)] border-[var(--line-strong)]",
        pillSub: "text-sky-300/90",
        divider: "border-sky-500/15",
      };

  const gapChip =
    activePrediction.daysSinceLast !== null
      ? `${activePrediction.daysSinceLast}d ago · ${PHASE_LABELS[activePrediction.phase]}`
      : PHASE_LABELS[activePrediction.phase];

  return (
    <div className={`rounded-xl border px-3 py-2.5 text-xs ${theme.surface}`}>
      {/* Compact top row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 font-medium ${theme.label}`}>
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Predicted:</span>
            <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
              {activePrediction.headline}
            </span>
          </span>

          <span className="rounded-md border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
            {gapChip}
          </span>

          {activePrediction.source === "ai" && (
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${theme.badge}`}
            >
              {providerLabel(activePrediction.aiProvider)}
            </span>
          )}

          {activePrediction.carryoverNotes.slice(0, 2).map((note) => {
            const up = note.changePct >= 0;
            const Icon = up ? ArrowUpRight : ArrowDownRight;
            const color = up
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/25 bg-rose-500/10 text-rose-300";
            return (
              <span
                key={note.exerciseName}
                className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${color}`}
                title={`Carryover: ${note.carryoverPct > 0 ? "+" : ""}${note.carryoverPct.toFixed(1)}% (${note.daysAgo}d ago)`}
              >
                <span className="max-w-[110px] truncate">{note.exerciseName}</span>
                <span>
                  {up ? "+" : ""}
                  {Math.round(note.changePct)}%
                </span>
                <Icon className="h-2.5 w-2.5 shrink-0" />
              </span>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canApplyTarget && (
            <button
              type="button"
              onClick={() =>
                handleApply({
                  weightKg: activePrediction.suggestedWeightKg,
                  reps: isIso ? undefined : activePrediction.suggestedReps,
                  timeSeconds: isIso
                    ? activePrediction.suggestedTimeSeconds
                    : undefined,
                })
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${theme.button}`}
            >
              {appliedFlash ? (
                <>
                  <Check className="h-3 w-3" />
                  Applied
                </>
              ) : (
                "Use target"
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <Calculator className="h-3 w-3" />
            <span className="hidden sm:inline">Calculator &amp; AI</span>
            <span className="sm:hidden">AI</span>
            {expanded ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>

      {/* Reason line */}
      <p className="mt-1 text-[11px] leading-snug text-[var(--ink-secondary)]">
        {activePrediction.reason}
      </p>

      {/* Expanded calculator & AI coach */}
      {expanded && (
        <div className={`mt-2.5 space-y-2.5 border-t pt-2.5 ${theme.divider}`}>
          {!isIso && (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                <span>Target-rep converter (tap to apply)</span>
                {activePrediction.projected1RM ? (
                  <span className="tabular-nums text-[var(--ink-primary)]">
                    Est. 1RM: {activePrediction.projected1RM.toFixed(1)}kg
                  </span>
                ) : null}
              </div>

              {repTargets.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {repTargets.map((item) => (
                    <button
                      key={item.reps}
                      type="button"
                      onClick={() =>
                        handleApply({
                          weightKg: item.weightKg,
                          reps: item.reps,
                        })
                      }
                      className={`flex flex-col items-center rounded-lg border px-2 py-1.5 transition ${theme.pill}`}
                    >
                      <span className="text-[10px] text-[var(--ink-muted)]">
                        {item.reps} reps
                      </span>
                      <span
                        className={`text-xs font-semibold tabular-nums ${theme.pillSub}`}
                      >
                        {item.weightKg}kg
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Log a weighted set to see rep-range weight conversions.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAskAi}
                disabled={loadingAi}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-60 ${theme.button}`}
              >
                {loadingAi ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analyzing…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Ask AI Coach
                  </>
                )}
              </button>

              {activePrediction.source === "ai" && (
                <button
                  type="button"
                  onClick={() => {
                    setAiOverride(null);
                    setAiMessage(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset to local
                </button>
              )}
            </div>

            {activePrediction.source === "ai" && (
              <span className="text-[10px] text-[var(--ink-muted)]">
                Powered by {providerLabel(activePrediction.aiProvider)}
              </span>
            )}
          </div>

          {aiMessage && (
            <p className="rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--ink-secondary)]">
              {aiMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
