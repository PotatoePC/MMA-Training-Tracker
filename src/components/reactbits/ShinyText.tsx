"use client";

/**
 * Inspired by React Bits ShinyText (DavidHDev/react-bits, MIT + Commons Clause v1.0).
 * Re-themed for Round using a pure CSS gradient sweep that pauses cleanly under reduced motion.
 */

import type { CSSProperties, ReactNode } from "react";

interface ShinyTextProps {
  text?: string;
  children?: ReactNode;
  disabled?: boolean;
  speed?: number;
  className?: string;
}

export function ShinyText({
  text,
  children,
  disabled = false,
  speed = 4.5,
  className = "",
}: ShinyTextProps) {
  const style = disabled
    ? undefined
    : ({
        "--round-shine-duration": `${speed}s`,
      } as CSSProperties);

  return (
    <span
      style={style}
      className={`${
        disabled ? "text-[var(--ink-primary)]" : "round-shiny-text"
      } inline-block ${className}`}
    >
      {children ?? text}
    </span>
  );
}
