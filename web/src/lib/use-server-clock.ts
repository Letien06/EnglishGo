"use client";

import { useEffect, useState } from "react";

/**
 * Monotonic server-anchored clock: advances `serverNowMillis` by `performance.now()`
 * elapsed time so client wall-clock skew never breaks expiry checks, while ticking
 * cleanly once per second only while `enabled` is true.
 */
export function useServerClock(serverNowMillis?: number, enabled = true, tickMs = 1000): number {
  const [anchor, setAnchor] = useState<{ serverBase: number; perfBase: number }>(() => ({
    serverBase: serverNowMillis ?? Date.now(),
    perfBase: typeof performance !== "undefined" ? performance.now() : 0,
  }));
  const [nowMillis, setNowMillis] = useState<number>(anchor.serverBase);

  useEffect(() => {
    if (serverNowMillis == null) return;
    const nextPerf = typeof performance !== "undefined" ? performance.now() : 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnchor({ serverBase: serverNowMillis, perfBase: nextPerf });
    setNowMillis(serverNowMillis);
  }, [serverNowMillis]);

  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      const elapsed = typeof performance !== "undefined" ? Math.max(0, performance.now() - anchor.perfBase) : 0;
      setNowMillis(anchor.serverBase + elapsed);
    };
    const timer = window.setInterval(update, tickMs);
    const onVisibility = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [anchor.perfBase, anchor.serverBase, enabled, tickMs]);

  return nowMillis;
}
