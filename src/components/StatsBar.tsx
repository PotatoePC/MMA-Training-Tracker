"use client";

import type { TrainingSession, SessionType } from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";

interface StatsBarProps {
  sessions: TrainingSession[];
  year: number;
  month: number;
}

export function StatsBar({ sessions, year, month }: StatsBarProps) {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthSessions = sessions.filter((s) => s.date.startsWith(prefix));

  const counts: Record<SessionType, number> = {
    strength: 0,
    cardio: 0,
    grappling: 0,
    striking: 0,
  };
  for (const s of monthSessions) {
    counts[s.type]++;
  }

  return (
    <div className="grid grid-cols-2 border-y border-[var(--line-subtle)] sm:grid-cols-4">
      {(Object.keys(counts) as SessionType[]).map((type, idx) => {
        const c = SESSION_COLORS[type];
        const dividerClass =
          idx === 0
            ? ""
            : idx === 2
              ? "border-t border-[var(--line-subtle)] sm:border-t-0 sm:border-l"
              : idx === 3
                ? "border-t border-l border-[var(--line-subtle)] sm:border-t-0"
                : "border-l border-[var(--line-subtle)]";

        return (
          <div
            key={type}
            className={`px-4 py-3.5 sm:px-5 sm:py-4 ${dividerClass}`}
          >
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: c.hex }}
              />
              <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                {c.label}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <p className="font-display text-3xl font-semibold tabular-nums tracking-tight text-[var(--ink-primary)]">
                {counts[type]}
              </p>
              <span className="text-[11px] text-[var(--ink-muted)]">
                this month
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
