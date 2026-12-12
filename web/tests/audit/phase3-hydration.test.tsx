import React from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticatedSessionProvider } from "@/components/AuthenticatedSessionContext";
import TestDashboardClient from "@/app/(app)/_components/TestDashboardClient";
import StudyStreakBadge from "@/components/StudyStreakBadge";
import { setActiveLearnerId } from "@/lib/client-learning-progress-cache";
import { publishStudyStreak } from "@/lib/client-study-streak-cache";
import type { DauToeicPartTest } from "@/types/dautoeic";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/listen",
}));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

const sampleTests: DauToeicPartTest[] = [
  {
    testId: "vol1-t1",
    testName: "Test 1",
    setName: "TOEIC Vol 1",
    part: 1,
    questionCount: 6,
    itemCount: 6,
    done: 6,
    correct: 4,
    wrong: 2,
    nextIndex: 0,
  },
  {
    testId: "vol1-t2",
    testName: "Test 2",
    setName: "TOEIC Vol 1",
    part: 1,
    questionCount: 6,
    itemCount: 6,
    done: 0,
    correct: 0,
    wrong: 0,
    nextIndex: 0,
  },
];

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("React", React);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ success: true, data: { uid: "uid-123", tests: sampleTests } }), { status: 200 })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function renderSsrAndHydrate(
  renderElement: () => React.ReactElement,
  prepareClientBrowserState: () => void,
) {
  // 1. Simulate true server render (no window / no localStorage)
  const originalWindow = globalThis.window;
  vi.stubGlobal("window", undefined);
  const serverHtml = renderToString(renderElement());
  vi.stubGlobal("window", originalWindow);

  // 2. Populate warm browser localStorage state before client hydration
  prepareClientBrowserState();

  // 3. Hydrate server HTML on client and capture any React hydration mismatch (#418)
  const container = document.createElement("div");
  container.innerHTML = serverHtml;
  document.body.appendChild(container);
  const recoverableErrors: unknown[] = [];
  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  let root: ReturnType<typeof hydrateRoot> | null = null;
  try {
    await act(async () => {
      root = hydrateRoot(container, renderElement(), {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });
  } finally {
    await act(async () => {
      root?.unmount();
    });
    container.remove();
  }

  return {
    recoverableErrors,
    consoleErrors: consoleErrorSpy.mock.calls.map((args) => args.map(String).join(" ")),
  };
}

describe("P2-20: SSR + client hydration produces zero React #418 mismatches on /listen", () => {
  it("hydrates TestDashboardClient cleanly when localStorage already has the logged-in learner UID (warm cache)", async () => {
    const { recoverableErrors, consoleErrors } = await renderSsrAndHydrate(
      () => (
        <AuthenticatedSessionProvider authenticated={false}>
          <TestDashboardClient
            skill="listening"
            part={1}
            initialTests={sampleTests}
            initialError={false}
            initialProgressUid="uid-123"
          />
        </AuthenticatedSessionProvider>
      ),
      () => {
        setActiveLearnerId("uid-123");
      },
    );

    expect(recoverableErrors).toHaveLength(0);
    expect(consoleErrors.filter((m) => /hydrat|418|mismatch/i.test(m))).toHaveLength(0);
  });

  it("hydrates TestDashboardClient cleanly for guests and when localStorage has another user's UID", async () => {
    const guest = await renderSsrAndHydrate(
      () => (
        <AuthenticatedSessionProvider authenticated={false}>
          <TestDashboardClient
            skill="listening"
            part={1}
            initialTests={sampleTests.map((t) => ({ ...t, done: 0, correct: 0, wrong: 0 }))}
            initialError={false}
            initialProgressUid={null}
          />
        </AuthenticatedSessionProvider>
      ),
      () => {
        setActiveLearnerId("stale-other-uid");
      },
    );
    expect(guest.recoverableErrors).toHaveLength(0);
    expect(guest.consoleErrors.filter((m) => /hydrat|418|mismatch/i.test(m))).toHaveLength(0);

    const switchedUser = await renderSsrAndHydrate(
      () => (
        <AuthenticatedSessionProvider authenticated={false}>
          <TestDashboardClient
            skill="listening"
            part={1}
            initialTests={sampleTests}
            initialError={false}
            initialProgressUid="uid-123"
          />
        </AuthenticatedSessionProvider>
      ),
      () => {
        setActiveLearnerId("other-uid-999");
      },
    );
    expect(switchedUser.recoverableErrors).toHaveLength(0);
    expect(switchedUser.consoleErrors.filter((m) => /hydrat|418|mismatch/i.test(m))).toHaveLength(0);
  });

  it("hydrates StudyStreakBadge and OnlineClock cleanly when localStorage has cached streak and online presence", async () => {
    const todayKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const { recoverableErrors, consoleErrors } = await renderSsrAndHydrate(
      () => (
        <StudyStreakBadge
          uid="uid-123"
          initialStreak={{
            streakDays: 2,
            studiedToday: false,
            todayActivityCount: 0,
            todayDateKey: todayKey,
            authenticated: true,
            onlineSecondsToday: 120,
          }}
        />
      ),
      () => {
        localStorage.setItem(
          "studyOnlinePresence:uid-123",
          JSON.stringify({
            dateKey: todayKey,
            seconds: 2149,
            totalSeconds: 25963,
            running: true,
            synced: true,
          }),
        );
        publishStudyStreak(
          "uid-123",
          {
            streakDays: 5,
            studiedToday: true,
            todayActivityCount: 3,
            todayDateKey: todayKey,
            authenticated: true,
            onlineSecondsToday: 2149,
          },
          true,
        );
      },
    );

    expect(recoverableErrors).toHaveLength(0);
    expect(consoleErrors.filter((m) => /hydrat|418|mismatch/i.test(m))).toHaveLength(0);
  });
});
