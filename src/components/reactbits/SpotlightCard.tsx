"use client";

/**
 * Inspired by React Bits SpotlightCard (DavidHDev/react-bits, MIT + Commons Clause v1.0).
 * Re-themed for Round's tinted obsidian Liquid Glass tokens with GPU-composited halo transforms.
 */

import { useRef, useState, type HTMLAttributes, type MouseEvent } from "react";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  spotlightColor?: string;
}

export function SpotlightCard({
  children,
  className = "",
  spotlightColor = "rgba(168, 240, 20, 0.14)",
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...rest
}: SpotlightCardProps) {
  const haloRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (haloRef.current) {
      haloRef.current.style.transform = `translate3d(${x - 220}px, ${y - 220}px, 0)`;
    }
    onMouseMove?.(event);
  };

  const handleMouseEnter = (event: MouseEvent<HTMLDivElement>) => {
    setIsHovered(true);
    onMouseEnter?.(event);
  };

  const handleMouseLeave = (event: MouseEvent<HTMLDivElement>) => {
    setIsHovered(false);
    onMouseLeave?.(event);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`squircle-card relative overflow-hidden ${className}`}
      {...rest}
    >
      {/* Subtle resting top edge glow for touch devices & reduced motion */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-55 transition-opacity duration-300 motion-reduce:opacity-45"
        style={{
          background: `radial-gradient(65% 100% at 50% 0%, ${spotlightColor}, transparent 75%)`,
        }}
      />

      {/* GPU-composited pointer-tracking halo */}
      <div
        ref={haloRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-[440px] w-[440px] rounded-full will-change-transform transition-opacity duration-300 motion-reduce:hidden"
        style={{
          opacity: isHovered ? 1 : 0,
          background: `radial-gradient(circle, ${spotlightColor} 0%, transparent 66%)`,
          transform: "translate3d(-220px, -220px, 0)",
        }}
      />

      <div className="relative z-10">{children}</div>
    </div>
  );
}
