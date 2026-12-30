"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { RING_METRIC_LIST, RING_METRIC_META } from "@/lib/rings";
import type { RingMetricId } from "@/lib/types";

interface RingMetricSelectProps {
  value: RingMetricId;
  onChange: (next: RingMetricId) => void;
  ariaLabel: string;
  accentColor: string;
  size?: "sm" | "md";
}

export function RingMetricSelect({
  value,
  onChange,
  ariaLabel,
  accentColor,
  size = "md",
}: RingMetricSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selected = RING_METRIC_META[value];

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const triggerHeight = size === "sm" ? "h-[40px] rounded-[12px]" : "h-[42px] rounded-[14px]";

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={[
          "flex w-full items-center justify-between gap-2 bg-[var(--bg-elevated)] px-3.5 text-left text-[14px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lime-active)]/50",
          triggerHeight,
        ].join(" ")}
      >
        <span className="truncate leading-none">{selected.label}</span>
        <ChevronDown
          className={[
            "h-4 w-4 shrink-0 text-[var(--ink-secondary)] transition-transform duration-150",
            open ? "rotate-180" : "",
          ].join(" ")}
          strokeWidth={2.2}
        />
      </button>

      <AnimatePresence>
        {open ? (
          <m.div
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 left-0 z-50 mt-1.5 max-h-[240px] overflow-y-auto rounded-[16px] border border-[var(--line-strong)] bg-[#141923] p-1.5 shadow-[0_18px_40px_rgba(3,5,10,0.7)]"
          >
            {RING_METRIC_LIST.map((item) => {
              const isSelected = item.id === value;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(item.id);
                    setOpen(false);
                  }}
                  className={[
                    "flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] transition-colors",
                    isSelected
                      ? "bg-[var(--bg-hover)] font-semibold text-[var(--ink-primary)]"
                      : "font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]",
                  ].join(" ")}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      {item.unit}
                    </span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5"
                        style={{ color: accentColor }}
                        strokeWidth={2.5}
                      />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
