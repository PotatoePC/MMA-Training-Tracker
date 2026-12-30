"use client";

import { MotionConfig, m } from "motion/react";
import { CalendarDays, Dumbbell, TrendingUp } from "lucide-react";

export type RoundTab = "summary" | "workout" | "calendar" | "trends";

export interface LiquidTabBarProps {
  activeTab: RoundTab;
  onChange: (tab: RoundTab) => void;
}

const TABS: readonly { id: RoundTab; label: string }[] = [
  { id: "summary", label: "Summary" },
  { id: "workout", label: "Workout" },
  { id: "calendar", label: "Calendar" },
  { id: "trends", label: "Trends" },
];

function SummaryRingsIcon({ active }: { active: boolean }) {
  const strokeWidth = active ? 2.4 : 2;
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth={strokeWidth} opacity={active ? 1 : 0.9} />
      <circle cx="12" cy="12" r="5.9" stroke="currentColor" strokeWidth={strokeWidth} opacity={active ? 0.95 : 0.78} />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth={strokeWidth} opacity={active ? 0.9 : 0.68} />
    </svg>
  );
}

function TabIcon({ id, active }: { id: RoundTab; active: boolean }) {
  const strokeWidth = active ? 2.3 : 1.95;
  switch (id) {
    case "summary":
      return <SummaryRingsIcon active={active} />;
    case "workout":
      return <Dumbbell className="h-[19px] w-[19px]" strokeWidth={strokeWidth} />;
    case "calendar":
      return <CalendarDays className="h-[19px] w-[19px]" strokeWidth={strokeWidth} />;
    case "trends":
      return <TrendingUp className="h-[19px] w-[19px]" strokeWidth={strokeWidth} />;
  }
}

export function LiquidTabBar({ activeTab, onChange }: LiquidTabBarProps) {
  const activeIndex = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

  return (
    <MotionConfig reducedMotion="user">
      <nav
        aria-label="Primary navigation"
        className="liquid-glass fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-1/2 z-40 h-[64px] w-[min(calc(100%-28px),400px)] -translate-x-1/2 rounded-full p-[5px]"
      >
        <div role="tablist" className="relative grid h-full w-full grid-cols-4">
          {/* Sliding frosted inner active capsule (GPU translateX spring compatible with domAnimation) */}
          <m.span
            aria-hidden="true"
            initial={false}
            animate={{ x: `${activeIndex * 100}%` }}
            transition={{ type: "spring", stiffness: 440, damping: 34 }}
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-1/4 rounded-full"
            style={{
              background: "rgba(230, 238, 250, 0.12)",
              boxShadow:
                "inset 0 1px 0.5px rgba(240, 246, 255, 0.24), inset 0 -1px 1px rgba(6, 9, 14, 0.22)",
              border: "1px solid rgba(230, 240, 255, 0.10)",
            }}
          />

          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={tab.label}
                onClick={() => onChange(tab.id)}
                className={`relative z-10 flex h-full flex-col items-center justify-center gap-[2px] rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--lime-active)] ${
                  active
                    ? "text-[var(--lime-active)]"
                    : "text-[var(--ink-primary)]/85 hover:text-[var(--ink-primary)]"
                }`}
              >
                <m.span
                  animate={{ scale: active ? 1.06 : 1 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="flex items-center justify-center"
                >
                  <TabIcon id={tab.id} active={active} />
                </m.span>
                <span className="text-[10.5px] font-semibold leading-none tracking-[-0.01em]">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </MotionConfig>
  );
}
