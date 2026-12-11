"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { StudyCompanion } from "@/app/(app)/hub/DashboardArt";
import { categoryFromPathname, pickEncouragement, type StudySplashCategory } from "./CuteStudySplash";

// Instant cached navigations stay invisible; server transitions that take
// longer than SHOW_DELAY_MS greet the learner with a cute encouraging mascot
// card while the fully-hydrated destination page prepares to paint.
const SHOW_DELAY_MS = 160;
const MIN_VISIBLE_MS = 280;
const MAX_VISIBLE_MS = 5000;
const READY_EVENT = "englishgo:overdelay-ready";
const BEGIN_EVENT = "englishgo:overdelay-begin";
const ACTIVE_ATTR = "data-overdelay-active";
const ROUTE_READY_KEY = "route-ready";

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function samePageHashLink(link: HTMLAnchorElement): boolean {
  const href = link.getAttribute("href") ?? "";
  return href.startsWith("#") && href.length > 1;
}

function shouldTrackLink(link: HTMLAnchorElement): boolean {
  if (link.target && link.target !== "_self") return false;
  if (link.hasAttribute("download")) return false;
  if (samePageHashLink(link)) return false;
  if (!link.href) return false;

  try {
    const target = new URL(link.href);
    if (target.origin !== window.location.origin) return false;
    return target.pathname + target.search !== window.location.pathname + window.location.search;
  } catch {
    return false;
  }
}

function labelForHref(href: string): { label: string; category: StudySplashCategory } {
  try {
    const path = new URL(href).pathname;
    const category = categoryFromPathname(path);
    if (path.startsWith("/listen")) return { label: "Đang mở phần Nghe...", category };
    if (path.startsWith("/read")) return { label: "Đang mở phần Đọc...", category };
    if (path.startsWith("/vocab")) return { label: "Đang mở phần Từ vựng...", category };
    if (path.startsWith("/practice")) return { label: "Đang mở bài luyện...", category };
    if (path.startsWith("/ai/writing") || path.startsWith("/writing")) return { label: "Đang mở phần Viết...", category };
    if (path.startsWith("/hub")) return { label: "Đang về Trang chủ...", category };
    if (path.startsWith("/leaderboard")) return { label: "Đang mở bảng xếp hạng...", category };
    if (path.startsWith("/admin")) return { label: "Đang mở trang quản trị...", category };
    return { label: "Đang mở trang...", category };
  } catch {
    return { label: "Đang mở trang...", category: "generic" };
  }
}

export default function AppOverdelay() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = useMemo(
    () => `${pathname}?${searchParams.toString()}`,
    [pathname, searchParams],
  );
  const [visible, setVisible] = useState(false);
  const [label, setLabel] = useState("Đang tải...");
  const [quote, setQuote] = useState(() => pickEncouragement("generic", 0));
  const startedAtRef = useRef(0);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const waitForRef = useRef<string | null>(null);
  const quoteSeedRef = useRef(0);

  useEffect(() => {
    function clearTimers(clearWait = true) {
      if (showTimerRef.current) window.clearTimeout(showTimerRef.current);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
      showTimerRef.current = null;
      hideTimerRef.current = null;
      maxTimerRef.current = null;
      if (clearWait) waitForRef.current = null;
    }

    function finish(force = false) {
      if (waitForRef.current && !force) return;
      waitForRef.current = null;
      if (showTimerRef.current) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (maxTimerRef.current) {
        window.clearTimeout(maxTimerRef.current);
        maxTimerRef.current = null;
      }
      const elapsed = Date.now() - startedAtRef.current;
      const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        document.documentElement.removeAttribute(ACTIVE_ATTR);
        setVisible(false);
      }, remaining);
    }

    function begin(
      nextLabel: string,
      maxMs = MAX_VISIBLE_MS,
      waitFor: string | null = null,
      category: StudySplashCategory = "generic",
    ) {
      clearTimers();
      document.documentElement.setAttribute(ACTIVE_ATTR, "true");
      waitForRef.current = waitFor;
      setLabel(nextLabel);
      setQuote(pickEncouragement(category, quoteSeedRef.current++));
      startedAtRef.current = Date.now();
      showTimerRef.current = window.setTimeout(() => {
        setVisible(true);
        startedAtRef.current = Date.now();
      }, SHOW_DELAY_MS);
      maxTimerRef.current = window.setTimeout(() => finish(true), maxMs);
    }

    function handleReady(event: Event) {
      const detail = event instanceof CustomEvent ? event.detail as { key?: unknown; force?: unknown } | undefined : undefined;
      if (detail?.force === true) {
        finish(true);
        return;
      }
      if (!waitForRef.current) return;
      const key = typeof detail?.key === "string" ? detail.key : "";
      if (!key || key === waitForRef.current) finish(true);
    }

    function handleBegin(event: Event) {
      const detail = event instanceof CustomEvent
        ? event.detail as { label?: unknown; timeout?: unknown; waitFor?: unknown } | undefined
        : undefined;
      const timeout = Number(detail?.timeout);
      begin(
        typeof detail?.label === "string" ? detail.label : "Đang xử lý...",
        Number.isFinite(timeout) && timeout > 0 ? timeout : MAX_VISIBLE_MS,
        typeof detail?.waitFor === "string" ? detail.waitFor : null,
        "generic",
      );
    }

    function handlePageShow() {
      finish();
    }

    function handleClick(event: MouseEvent) {
      if (event.defaultPrevented || isModifiedClick(event)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;

      const manual = target.closest<HTMLElement>("[data-overdelay]");
      if (manual) {
        const timeout = Number(manual.dataset.overdelayTimeout);
        begin(
          manual.dataset.overdelay || "Đang xử lý...",
          Number.isFinite(timeout) && timeout > 0 ? timeout : 3500,
          manual.dataset.overdelayWaitFor || null,
          "generic",
        );
        return;
      }

      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (link && shouldTrackLink(link)) {
        const meta = labelForHref(link.href);
        begin(
          link.dataset.overdelay || meta.label,
          MAX_VISIBLE_MS,
          link.dataset.overdelayWaitFor || ROUTE_READY_KEY,
          meta.category,
        );
      }
    }

    function handleSubmit(event: SubmitEvent) {
      if (event.defaultPrevented) return;
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.hasAttribute("data-no-overdelay")) return;
      const timeout = Number(form.dataset.overdelayTimeout);
      begin(
        form.dataset.overdelay || "Đang xử lý...",
        Number.isFinite(timeout) && timeout > 0 ? timeout : 2500,
        null,
        "generic",
      );
    }

    document.addEventListener("click", handleClick, true);
    document.addEventListener("submit", handleSubmit, true);
    window.addEventListener(BEGIN_EVENT, handleBegin);
    window.addEventListener(READY_EVENT, handleReady);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("submit", handleSubmit, true);
      window.removeEventListener(BEGIN_EVENT, handleBegin);
      window.removeEventListener(READY_EVENT, handleReady);
      window.removeEventListener("pageshow", handlePageShow);
      clearTimers();
      document.documentElement.removeAttribute(ACTIVE_ATTR);
    };
  }, []);

  useEffect(() => {
    // A navigation has committed only after the new route tree has rendered.
    // Waiting for two frames ensures the destination gets a chance to paint
    // before the cute mascot splash fades out.
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent(READY_EVENT, {
          detail: { key: ROUTE_READY_KEY },
        }));
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [routeKey]);

  return (
    <div className={`overdelay-feedback ${visible ? "is-visible" : ""}`} aria-hidden="true">
      <div className="overdelay-progress" />
      <div className="overdelay-backdrop" />
      <div className="overdelay-splash">
        <div className="overdelay-mascot-wrap">
          <div className="mascot-float h-full w-full">
            <StudyCompanion />
          </div>
          <span className="mascot-sparkle -right-1 -top-1">✦</span>
          <span className="mascot-sparkle mascot-sparkle-delay -left-1 bottom-0.5">✧</span>
        </div>
        <div className="overdelay-splash-body">
          <span className="overdelay-splash-badge">
            <span className="overdelay-spinner" />
            <span>{label}</span>
          </span>
          <p className="overdelay-splash-quote">“{quote}”</p>
          <div className="overdelay-splash-bar"><span /></div>
        </div>
      </div>
    </div>
  );
}
