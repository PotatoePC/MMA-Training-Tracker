"use client";

import type { ReactNode } from "react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import { Toaster } from "sonner";

interface MotionProviderProps {
  children: ReactNode;
}

export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        {children}
        <Toaster
          position="top-center"
          theme="dark"
          offset={16}
          toastOptions={{
            className: "liquid-glass",
            style: {
              background: "var(--bg-glass)",
              color: "var(--ink-primary)",
              border: "1px solid var(--line-strong)",
              borderRadius: "9999px",
              boxShadow:
                "0 18px 40px rgba(3, 5, 10, 0.55), inset 0 1px 0.5px rgba(240, 246, 255, 0.26)",
              backdropFilter: "blur(22px) saturate(190%)",
              WebkitBackdropFilter: "blur(22px) saturate(190%)",
              padding: "10px 18px",
              fontSize: "13px",
              fontWeight: 600,
              letterSpacing: "-0.01em",
            },
          }}
        />
      </MotionConfig>
    </LazyMotion>
  );
}
