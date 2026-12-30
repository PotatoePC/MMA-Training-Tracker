"use client";

import type { TrainingSession, SessionType } from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import {
  getMonthGrid,
  toDateKey,
  formatMonthTitle,
  isSameMonth,
  isSameDay,
  WEEKDAY_LABELS,
} from "@/lib/calendar";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface CalendarMonthProps {
  year: number;
  month: number;
  sessions: TrainingSession[];
  selectedDate: string | null;
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
}

export function CalendarMonth({
  year,
  month,
  sessions,
  selectedDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onToday,
}: CalendarMonthProps) {
  const days = getMonthGrid(year, month);
  const currentMonth = new Date(year, month, 1);
  const today = new Date();

  const sessionsByDate = new Map<string, SessionType[]>();
  for (const s of sessions) {
    const existing = sessionsByDate.get(s.date) ?? [];
    if (!existing.includes(s.type)) {
      existing.push(s.type);
    }
    sessionsByDate.set(s.date, existing);
  }

  return (
    <div className="squircle-card flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--line-subtle)] px-5 py-4">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-[22px] font-bold tabular-nums tracking-[-0.025em] text-[var(--ink-primary)] sm:text-2xl">
            {formatMonthTitle(year, month)}
          </h2>
          <button
            type="button"
            onClick={onToday}
            className="rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--lime-active)] ring-1 ring-[var(--lime-active)]/25 transition hover:bg-[var(--bg-hover)] active:scale-95"
          >
            Today
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Previous month"
            className="liquid-glass-btn h-9 w-9 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="liquid-glass-btn h-9 w-9 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-[var(--line-subtle)] bg-[var(--bg-elevated)]/30">
        {WEEKDAY_LABELS.map((label) => (
          <div
            key={label}
            className="py-2.5 text-center font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]"
          >
            {label}
          </div>
        ))}
      </div>

      <div className="grid flex-1 grid-cols-7 grid-rows-6">
        {days.map((day) => {
          const key = toDateKey(day);
          const inMonth = isSameMonth(day, currentMonth);
          const isToday = isSameDay(day, today);
          const isSelected = selectedDate === key;
          const types = sessionsByDate.get(key) ?? [];
          const dayNum = day.getDate();

          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDate(key)}
              className={[
                "relative flex min-h-[68px] flex-col items-start border-b border-r border-[var(--line-subtle)] p-1.5 text-left transition sm:min-h-[78px] sm:p-2",
                "[&:nth-child(7n)]:border-r-0 [&:nth-last-child(-n+7)]:border-b-0",
                "hover:bg-[var(--bg-hover)]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--lime-active)]",
                !inMonth ? "bg-[var(--bg-canvas)]/40" : "bg-transparent",
                isSelected
                  ? "bg-[var(--lime-active)]/10 ring-2 ring-inset ring-[var(--lime-active)]/75"
                  : "",
              ].join(" ")}
            >
              <span
                className={[
                  "flex h-7 w-7 items-center justify-center rounded-full text-[13px] tabular-nums transition",
                  isToday
                    ? "bg-[#a8f014] font-bold text-[var(--ink-on-neon)] shadow-[0_0_12px_rgba(168,240,20,0.38)]"
                    : inMonth
                      ? "font-semibold text-[var(--ink-primary)]"
                      : "font-medium text-[var(--ink-muted)]/55",
                ].join(" ")}
              >
                {dayNum}
              </span>

              {types.length > 0 && (
                <div className="mt-auto flex flex-wrap gap-1 px-0.5 pb-0.5">
                  {types.map((type) => (
                    <span
                      key={type}
                      title={SESSION_COLORS[type].label}
                      className="h-[7px] w-[7px] rounded-full"
                      style={{
                        backgroundColor: SESSION_COLORS[type].hex,
                        boxShadow: `0 0 8px ${SESSION_COLORS[type].hex}80`,
                      }}
                    />
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line-subtle)] bg-[var(--bg-elevated)]/25 px-5 py-3">
        {(Object.keys(SESSION_COLORS) as SessionType[]).map((type) => (
          <div key={type} className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: SESSION_COLORS[type].hex,
                boxShadow: `0 0 6px ${SESSION_COLORS[type].hex}70`,
              }}
            />
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              {SESSION_COLORS[type].label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
