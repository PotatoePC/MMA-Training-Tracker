"use client";

interface RoundLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function RoundLogo({
  size = 32,
  showWordmark = false,
  className = "",
}: RoundLogoProps) {
  const strokeWidth = 9.5;
  const radii = {
    outer: 41,
    mid: 29.5,
    inner: 18,
  };

  const arcProps = (radius: number, progress: number) => {
    const circumference = 2 * Math.PI * radius;
    return {
      r: radius,
      strokeDasharray: `${circumference} ${circumference}`,
      strokeDashoffset: circumference * (1 - progress),
    };
  };

  const outer = arcProps(radii.outer, 0.82);
  const mid = arcProps(radii.mid, 0.68);
  const inner = arcProps(radii.inner, 0.54);

  return (
    <span
      className={`group inline-flex items-center gap-2.5 select-none ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        role="img"
        aria-label="Round emblem"
        className="shrink-0 overflow-visible transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-[16deg] group-hover:scale-[1.04] motion-reduce:transform-none motion-reduce:transition-none"
      >
        <g transform="rotate(-90 50 50)">
          {/* Dimmed concentric tracks */}
          <circle
            cx="50"
            cy="50"
            r={radii.outer}
            stroke="#fa114f"
            strokeOpacity="0.2"
            strokeWidth={strokeWidth}
          />
          <circle
            cx="50"
            cy="50"
            r={radii.mid}
            stroke="#a8f014"
            strokeOpacity="0.2"
            strokeWidth={strokeWidth}
          />
          <circle
            cx="50"
            cy="50"
            r={radii.inner}
            stroke="#1eeaef"
            strokeOpacity="0.2"
            strokeWidth={strokeWidth}
          />

          {/* Active rounded-cap arcs */}
          <circle
            cx="50"
            cy="50"
            r={outer.r}
            stroke="var(--ring-move, #fa114f)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={outer.strokeDasharray}
            strokeDashoffset={outer.strokeDashoffset}
            className="transition-[stroke-dashoffset,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[filter:drop-shadow(0_0_5px_rgba(250,17,79,0.55))] motion-reduce:transition-none"
          />
          <circle
            cx="50"
            cy="50"
            r={mid.r}
            stroke="var(--ring-exercise, #a8f014)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={mid.strokeDasharray}
            strokeDashoffset={mid.strokeDashoffset}
            className="transition-[stroke-dashoffset,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[filter:drop-shadow(0_0_5px_rgba(168,240,20,0.5))] motion-reduce:transition-none"
          />
          <circle
            cx="50"
            cy="50"
            r={inner.r}
            stroke="var(--ring-stand, #1eeaef)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={inner.strokeDasharray}
            strokeDashoffset={inner.strokeDashoffset}
            className="transition-[stroke-dashoffset,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[filter:drop-shadow(0_0_5px_rgba(30,234,239,0.5))] motion-reduce:transition-none"
          />
        </g>
      </svg>

      {showWordmark ? (
        <span className="font-display text-[20px] font-extrabold leading-none tracking-[-0.035em] text-[var(--ink-primary)]">
          Round
        </span>
      ) : null}
    </span>
  );
}
