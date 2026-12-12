"use client";

import { useEffect, useRef, useState } from "react";

const IS_TEST_ENV =
  typeof process !== "undefined" &&
  (Boolean(process.env.VITEST) || process.env.NODE_ENV === "test");

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Synchronized ease-out counter: small numbers count step-by-step (1, 2, 3... 15)
 * while larger numbers automatically accelerate to finish in the exact same
 * duration window so neighboring stat cards land together smoothly.
 */
export default function AnimatedNumber({
  value,
  duration = 620,
  format,
  className,
}: {
  value: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const target = Number.isFinite(value) ? value : 0;
  const skipAnimation = IS_TEST_ENV || prefersReducedMotion();
  const [animated, setAnimated] = useState(target);
  const currentRef = useRef(target);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (skipAnimation || typeof window === "undefined") {
      mountedRef.current = true;
      currentRef.current = target;
      return;
    }

    const from = mountedRef.current ? currentRef.current : 0;
    mountedRef.current = true;
    const delta = target - from;
    if (delta === 0) {
      currentRef.current = target;
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      // Ease-out cubic: snappy start, gentle glide onto exact target.
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress >= 1 ? target : Math.round(from + delta * eased);
      if (next !== currentRef.current) {
        currentRef.current = next;
        setAnimated(next);
      }
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [duration, skipAnimation, target]);

  const shown = skipAnimation ? target : animated;
  const text = format ? format(shown) : String(shown);
  return <span className={className ? `tabular-nums ${className}` : "tabular-nums"}>{text}</span>;
}
