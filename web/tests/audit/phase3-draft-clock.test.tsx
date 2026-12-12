import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DashboardClient from "@/app/(app)/hub/DashboardClient";
import PracticeTestLauncher, { type PracticeDraftSummary } from "@/app/(app)/practice/PracticeTestLauncher";
import { defaultDashboardPreferences, type DashboardView } from "@/lib/dashboard-model";
import { practiceDraftKey } from "@/lib/practice-draft-storage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

const uid = "learner-p117";
const sampleTest = {
  id: 42,
  externalId: "qa-42",
  title: "TOEIC Vol 1 - Test 1",
  type: "ETS",
  difficulty: null,
  duration: 120,
  totalQuestions: 200,
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P1-17: synchronized live draft clock across /hub and /practice without F5", () => {
  it("automatically transitions a 10s-remaining draft from Làm tiếp to Đã hết thời gian on /practice after 15s without F5", async () => {
    const serverNow = 1_000_000;
    const expiresAt = serverNow + 10_000;
    const draft: PracticeDraftSummary = {
      sessionKey: "practice-42-part-parts-1-time-4",
      testId: 42,
      mode: "part",
      parts: [1],
      durationMinutes: 4,
      answeredCount: 2,
      startedAtMillis: expiresAt - 4 * 60_000,
      expiresAtMillis: expiresAt,
      updatedAtMillis: serverNow - 1000,
      status: "ACTIVE",
      source: "server",
    };

    render(
      <PracticeTestLauncher
        tests={[sampleTest]}
        userUid={uid}
        serverDrafts={[draft]}
        serverNowMillis={serverNow}
      />,
    );

    expect(screen.getByRole("button", { name: "Làm tiếp" })).toBeInTheDocument();
    expect(screen.queryByText(/Đã hết thời gian/i)).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(screen.queryByRole("button", { name: "Làm tiếp" })).toBeNull();
    expect(screen.getByText(/Đã hết thời gian/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Làm lại" })).toBeInTheDocument();
  });

  it("drops an expiring resumeDraft from /hub Hero and Roadmap CTA after 15s without F5", async () => {
    const serverNow = 1_000_000;
    const initial: DashboardView = {
      greetingName: "An",
      todayDateKey: "2026-12-12",
      serverNowMillis: serverNow,
      preferences: defaultDashboardPreferences(),
      today: { reading: 0, listening: 0, practice: 0, vocab: 0, writing: 0, video: 0, studySeconds: 0, speaking: null, activities: 0, xp: 0 },
      stats: { reading: 0, listening: 0, practice: 0, vocab: 0, writing: 0, video: 0, studySeconds: 0, speaking: null, activities: 0, xp: 0 },
      streakDays: 1,
      longestStreakDays: 3,
      totalXp: 120,
      dueVocabWords: 25,
      resumeDraft: {
        title: "Test 1 · Part 1",
        href: "/practice/session/42?mode=part&parts=1&time=4",
        answeredCount: 2,
        expiresAtMillis: serverNow + 10_000,
      },
    };

    render(<DashboardClient initial={initial} uid={uid} />);
    expect(screen.getAllByText(/Tiếp tục: Test 1 · Part 1/i).length).toBeGreaterThan(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(screen.queryAllByText(/Tiếp tục: Test 1 · Part 1/i)).toHaveLength(0);
    expect(screen.getByRole("link", { name: /Ôn từ đến hạn ngay/i })).toBeInTheDocument();
  });

  it("never grants fresh 120 minutes to a local draft missing startedAtMillis and clears state on userUid switch", () => {
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-exam-parts-1-2-3-4-5-6-7-time-120"),
      JSON.stringify({
        ownerUid: uid,
        answers: { 1: { selectedOptionId: 65 } },
        // missing startedAtMillis!
      }),
    );

    const view = render(<PracticeTestLauncher tests={[sampleTest]} userUid={uid} serverNowMillis={2_000_000} />);
    expect(screen.queryByRole("button", { name: "Làm tiếp" })).toBeNull();
    expect(screen.getByText(/Đã hết thời gian/i)).toBeInTheDocument();

    // Switching userUid without unmounting must wipe previous user's drafts immediately
    view.rerender(<PracticeTestLauncher tests={[sampleTest]} userUid="another-user" serverNowMillis={2_000_000} />);
    fireEvent.click(screen.getByRole("button", { name: "Đang làm dở" }));
    expect(screen.getByRole("button", { name: "Xóa bộ lọc" })).toBeInTheDocument();
  });

  it("merges 3 sessions on Test 42 (Part 1, Part 5, Full Test) across local-only, server-only, duplicate, and ignores wrong UID", () => {
    const serverNow = 5_000_000;
    const serverDrafts: PracticeDraftSummary[] = [
      {
        sessionKey: "practice-42-part-parts-1-time-4",
        testId: 42,
        mode: "part",
        parts: [1],
        durationMinutes: 4,
        answeredCount: 2,
        startedAtMillis: serverNow - 60_000,
        expiresAtMillis: serverNow + 180_000,
        updatedAtMillis: serverNow - 10_000,
        status: "ACTIVE",
        source: "server",
      },
      {
        sessionKey: "practice-42-exam-parts-1-2-3-4-5-6-7-time-120",
        testId: 42,
        mode: "exam",
        parts: [1, 2, 3, 4, 5, 6, 7],
        durationMinutes: 120,
        answeredCount: 10,
        startedAtMillis: serverNow - 200 * 60_000,
        expiresAtMillis: serverNow - 80 * 60_000,
        updatedAtMillis: serverNow - 100_000,
        status: "EXPIRED",
        source: "server",
      },
    ];
    // Duplicate of Part 1 on local (same startedAtMillis, more recent answer), local-only Part 5, and wrong UID draft
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-part-parts-1-time-4"),
      JSON.stringify({
        ownerUid: uid,
        startedAtMillis: serverNow - 60_000,
        updatedAtMillis: serverNow - 2_000,
        answers: { 1: { selectedOptionId: 65 }, 2: { selectedOptionId: 66 }, 3: { selectedOptionId: 67 } },
      }),
    );
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-part-parts-5-time-18"),
      JSON.stringify({
        ownerUid: uid,
        startedAtMillis: serverNow - 120_000,
        updatedAtMillis: serverNow - 5_000,
        answers: { 101: { selectedOptionId: 1011 } },
      }),
    );
    localStorage.setItem(
      practiceDraftKey("other-uid-999", "practice-42-part-parts-7-time-54"),
      JSON.stringify({
        ownerUid: "other-uid-999",
        startedAtMillis: serverNow - 30_000,
        updatedAtMillis: serverNow - 1_000,
        answers: { 147: { selectedOptionId: 1471 } },
      }),
    );

    render(
      <PracticeTestLauncher
        tests={[sampleTest]}
        userUid={uid}
        serverDrafts={serverDrafts}
        serverNowMillis={serverNow}
      />,
    );

    // All 3 sessions for Test 42 must render (Part 1 deduplicated, Part 5 local-only, Full Test server-only expired); Part 7 from other UID hidden
    expect(screen.getAllByText(/Part 1/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Part 5/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Full Test/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Part 7/i)).toBeNull();
    expect(screen.getAllByRole("button", { name: "Làm tiếp" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Làm lại" })).toHaveLength(1);
  });
});
