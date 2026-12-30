"use client";

import { useEffect, useRef, useState } from "react";
import { Swords, Shield, Check, Loader2 } from "lucide-react";
import type { CombatSessionData, SessionType } from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";

interface CombatFormProps {
  type: "grappling" | "striking";
  initial?: CombatSessionData;
  saveState?: "idle" | "saving" | "saved";
  onAutoSave?: (data: CombatSessionData) => void;
  onSubmit: (data: CombatSessionData) => void;
  onCancel: () => void;
  onDiscard?: () => void;
}

export function CombatForm({
  type,
  initial,
  saveState = "idle",
  onAutoSave,
  onSubmit,
  onCancel,
  onDiscard,
}: CombatFormProps) {
  const [feltRating, setFeltRating] = useState(initial?.feltRating ?? 7);
  const [learned, setLearned] = useState(initial?.learned ?? "");
  const [improvements, setImprovements] = useState(
    initial?.improvements ?? ""
  );
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const didMountRef = useRef(false);
  const onAutoSaveRef = useRef(onAutoSave);

  useEffect(() => {
    onAutoSaveRef.current = onAutoSave;
  }, [onAutoSave]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!onAutoSaveRef.current) return;
    onAutoSaveRef.current({
      feltRating,
      learned,
      improvements,
    });
  }, [feltRating, learned, improvements]);

  const colors = SESSION_COLORS[type as SessionType];
  const Icon = type === "grappling" ? Shield : Swords;
  const accent =
    type === "grappling"
      ? {
          text: "text-rose-300",
          btn: "bg-rose-500 hover:bg-rose-400 text-[#1c0c13]",
          ring: "accent-rose-400",
          badge: "bg-rose-500/20 text-rose-300",
          border: "focus:border-rose-400/50 focus:ring-rose-500/20",
          active: "bg-rose-500 text-[#1c0c13]",
        }
      : {
          text: "text-red-400",
          btn: "bg-red-500 hover:bg-red-400 text-[#1c0907]",
          ring: "accent-red-400",
          badge: "bg-red-500/20 text-red-300",
          border: "focus:border-red-400/50 focus:ring-red-500/20",
          active: "bg-red-500 text-[#1c0907]",
        };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      feltRating,
      learned: learned.trim(),
      improvements: improvements.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`flex items-center gap-2 ${accent.text}`}>
          <Icon className="h-5 w-5" />
          <h3 className="text-lg font-semibold">{colors.label} Journal</h3>
        </div>

        {onAutoSave && saveState === "saving" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
            <Loader2 className="h-3 w-3 animate-spin" />
            Saving…
          </span>
        )}
        {onAutoSave && saveState === "saved" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Saved <Check className="h-3 w-3" />
          </span>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className="text-sm font-medium text-[var(--ink-secondary)]">
            How I felt this session
          </label>
          <span
            className={`rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${accent.badge}`}
          >
            {feltRating}/10
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={10}
          value={feltRating}
          onChange={(e) => setFeltRating(parseInt(e.target.value, 10))}
          className={`h-2 w-full cursor-pointer appearance-none rounded-full bg-[var(--bg-hover)] ${accent.ring}`}
        />
        <div className="mt-2 flex justify-between gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setFeltRating(n)}
              className={[
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium tabular-nums transition",
                feltRating === n
                  ? accent.active
                  : "bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]",
              ].join(" ")}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-[var(--ink-muted)]">
          <span>Poor</span>
          <span>Excellent</span>
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-[var(--ink-secondary)]">
          What I learned this session
        </label>
        <textarea
          value={learned}
          onChange={(e) => setLearned(e.target.value)}
          rows={4}
          className={`w-full resize-y rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:ring-2 ${accent.border}`}
          placeholder="Techniques, insights, coaching cues…"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-[var(--ink-secondary)]">
          Areas for improvement / Focus points
        </label>
        <textarea
          value={improvements}
          onChange={(e) => setImprovements(e.target.value)}
          rows={4}
          className={`w-full resize-y rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:ring-2 ${accent.border}`}
          placeholder="What to drill next, mistakes to fix…"
        />
      </div>

      {onAutoSave ? (
        <div className="flex items-center gap-3 pt-2">
          {onDiscard ? (
            confirmDiscard ? (
              <div className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2">
                <span className="text-xs font-medium text-rose-200">Discard?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={onDiscard}
                    className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-[#1c0c13] transition hover:bg-rose-400"
                  >
                    Yes
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                className="flex-1 rounded-xl border border-[var(--line-subtle)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
              >
                Discard
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-[var(--line-subtle)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold shadow-sm transition ${accent.btn}`}
          >
            Done
          </button>
        </div>
      ) : (
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[var(--line-subtle)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold shadow-sm transition ${accent.btn}`}
          >
            Save Session
          </button>
        </div>
      )}
    </form>
  );
}
