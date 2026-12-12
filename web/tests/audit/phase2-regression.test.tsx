import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PracticeSessionClient from "@/app/(app)/practice/session/[testId]/PracticeSessionClient";
import PracticeTestLauncher from "@/app/(app)/practice/PracticeTestLauncher";
import ListenPracticeClient from "@/app/(app)/listen/practice/ListenPracticeClient";
import ReadPracticeClient from "@/app/(app)/read/practice/ReadPracticeClient";
import ReviewTodayClient from "@/app/(app)/vocab/review/ReviewTodayClient";
import { practiceDraftKey } from "@/lib/practice-draft-storage";
import type { PracticeSessionView } from "@/lib/services/practice";
import type { DauToeicDifficultySession } from "@/types/dautoeic";
import type { VocabWordCard } from "@/types/vocab";

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/MobileNavigationMenu", () => ({ default: () => null }));
vi.mock("@/lib/use-practice-resume", () => ({
  usePracticeResume: () => ({ markInteraction: vi.fn(), resumeStatus: "" }),
}));
vi.mock("@/lib/vocab-review-queue", () => ({
  useVocabReviewQueue: () => ({
    enqueue: vi.fn(),
    retry: vi.fn(),
    flush: vi.fn(async () => true),
    pending: [],
    pendingCount: 0,
    error: null,
    isSaving: false,
    lastSavedAtMillis: null,
  }),
}));

const uid = "learner-phase2";
const sampleTest = {
  id: 42,
  externalId: "qa-42",
  title: "TOEIC Vol 1 - Test 1",
  type: "ETS",
  difficulty: null,
  duration: 120,
  totalQuestions: 200,
};

function makeExamSession(overrides: Partial<PracticeSessionView> = {}): PracticeSessionView {
  return {
    test: sampleTest,
    config: { mode: "part", parts: [1], durationMinutes: 4, sessionKey: "practice-42-part-parts-1-time-4" },
    questions: [
      {
        id: 1,
        part: 1,
        skillType: "LISTENING",
        type: "MULTIPLE_CHOICE",
        content: "Photo 1",
        audioUrl: null,
        imageUrl: null,
        explanation: null,
        group: null,
      },
    ],
    optionsByQuestionId: {
      1: [
        { id: 65, content: "A", correct: false },
        { id: 66, content: "B", correct: false },
      ],
    },
    draftPayload: JSON.stringify({
      ownerUid: uid,
      answers: { 1: { selectedOptionId: 65 } },
      startedAtMillis: 100_000,
      updatedAtMillis: 150_000,
    }),
    startedAtMillis: 100_000,
    serverNowMillis: 150_000,
    expiresAtMillis: 340_000,
    ...overrides,
  };
}

function makePracticeSession(part: number): DauToeicDifficultySession {
  return {
    part,
    level: 1,
    title: `Part ${part}`,
    total: 2,
    items: [0, 1].map((idx) => ({
      id: `item-${part}-${idx}`,
      part,
      level: 1,
      itemType: null,
      errorRate: null,
      totalAttempts: null,
      wrongCount: null,
      audioUrl: null,
      imageUrl: null,
      transcript: null,
      translation: null,
      vocabulary: null,
      questions: [
        {
          id: `q-${part}-${idx}`,
          part,
          questionNumber: idx + 1,
          questionText: `Question ${idx + 1}`,
          section: null,
          testId: "vol1-t1",
          passageId: null,
          passageText: null,
          audioUrl: null,
          imageUrl: null,
          optionA: "A",
          optionB: "B",
          optionC: "C",
          optionD: "D",
          correctAnswer: "A",
          explanationVi: null,
          explanationEn: null,
          difficultyLevel: 1,
          orderIndex: idx + 1,
          translationVi: null,
          vocabulary: null,
          answerTranslationVi: null,
        },
      ],
    })),
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ success: true, data: { attemptId: 999 } }), { status: 200 })),
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P0-09: expired practice draft handling", () => {
  it("does not auto-submit when opening an already-expired draft and shows explicit recovery options", async () => {
    // 4-minute Part 1 draft started at 100s, expires at 340s, opened at 350s (10s expired)
    const expiredSession = makeExamSession({
      startedAtMillis: 100_000,
      expiresAtMillis: 340_000,
      serverNowMillis: 350_000,
    });
    vi.setSystemTime(350_000);
    render(<PracticeSessionClient session={expiredSession} userUid={uid} />);

    expect(screen.getByText(/đã hết thời gian làm bài/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Làm lại từ đầu/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Quay lại danh sách đề/i })).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    const submits = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submits).toHaveLength(0);
  });

  it("still auto-submits exactly once when an active session genuinely runs down to zero", async () => {
    const almostDone = makeExamSession({
      startedAtMillis: 100_000,
      expiresAtMillis: 103_000,
      serverNowMillis: 100_000,
    });
    vi.setSystemTime(100_000);
    render(<PracticeSessionClient session={almostDone} userUid={uid} />);
    expect(screen.getByText("00:00:03")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    const submits = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submits).toHaveLength(1);
  });
});

describe("P1-10: review/practice reload URL preserves exact part across Parts 1-7", () => {
  it.each([1, 2, 3, 4, 5, 6, 7])("writes canonical numeric part=%i on /review/practice navigation", (part) => {
    const skill = part >= 5 ? "reading" : "listening";
    window.history.replaceState({}, "", `/review/practice?skill=${skill}&part=${part}&testId=vol1-t1&run=qa`);
    const session = makePracticeSession(part);
    const props = {
      session,
      partId: `part${part}`,
      partNum: part,
      level: 1,
      mode: "normal",
      userLoggedIn: true,
      initialIndex: 0,
      userUid: uid,
      reviewRun: "qa",
    };
    render(part <= 4 ? <ListenPracticeClient {...props} assist={30} /> : <ReadPracticeClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Bài tiếp" }));

    const current = new URL(window.location.href);
    expect(current.pathname).toBe("/review/practice");
    expect(current.searchParams.get("part")).toBe(String(part));
    expect(current.searchParams.get("skill")).toBe(skill);
    expect(current.searchParams.get("testId")).toBe("vol1-t1");
    expect(current.searchParams.get("q")).toBe("1");
  });
});

describe("P1-11: multiple drafts for the same testId are all visible and distinct", () => {
  it("displays Part 1 (active), Part 5 (active), and Full Test (expired) drafts simultaneously for the same test", () => {
    const now = 1_000_000;
    vi.setSystemTime(now);
    // Active Part 1 (4m): started 60s ago
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-part-parts-1-time-4"),
      JSON.stringify({
        ownerUid: uid,
        answers: { 1: { selectedOptionId: 65 }, 2: { selectedOptionId: 66 } },
        startedAtMillis: now - 60_000,
        updatedAtMillis: now - 30_000,
      }),
    );
    // Active Part 5 (18m): started 120s ago
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-part-parts-5-time-18"),
      JSON.stringify({
        ownerUid: uid,
        answers: { 101: { selectedOptionId: 65 } },
        startedAtMillis: now - 120_000,
        updatedAtMillis: now - 20_000,
      }),
    );
    // Expired Full Test (120m): started 130m ago
    localStorage.setItem(
      practiceDraftKey(uid, "practice-42-exam-parts-1-2-3-4-5-6-7-time-120"),
      JSON.stringify({
        ownerUid: uid,
        answers: { 1: { selectedOptionId: 65 } },
        startedAtMillis: now - 130 * 60_000,
        updatedAtMillis: now - 125 * 60_000,
      }),
    );

    render(<PracticeTestLauncher tests={[sampleTest]} userUid={uid} />);
    fireEvent.click(screen.getByRole("button", { name: "Đang làm dở" }));

    expect(screen.getByText(/Part 1/)).toBeInTheDocument();
    expect(screen.getByText(/Part 5/)).toBeInTheDocument();
    expect(screen.getByText(/Full Test/)).toBeInTheDocument();
    expect(screen.getByText(/Đã hết thời gian/i)).toBeInTheDocument();
    // Active drafts have "Làm tiếp" (2 active drafts), expired draft has "Làm lại"
    expect(screen.getAllByRole("button", { name: "Làm tiếp" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Làm lại" })).toBeInTheDocument();

    // Cross-account isolation: another learner must never see previous learner's drafts
    cleanup();
    render(<PracticeTestLauncher tests={[sampleTest]} userUid="other-learner" />);
    fireEvent.click(screen.getByRole("button", { name: "Đang làm dở" }));
    expect(screen.queryByRole("button", { name: "Làm tiếp" })).toBeNull();
    expect(screen.getByRole("button", { name: "Xóa bộ lọc" })).toBeInTheDocument();
  });
});

describe("P1-12: honest due vocabulary summary when count aggregation fails", () => {
  it("shows honest updating notice instead of pretending batch size is account total when totalDueWords is null", () => {
    const words: VocabWordCard[] = Array.from({ length: 50 }, (_, idx) => ({
      id: idx + 1,
      word: `word-${idx + 1}`,
      meaning: `nghĩa ${idx + 1}`,
      partOfSpeech: "n",
      mastered: false,
    }));
    render(<ReviewTodayClient uid={uid} words={words} totalDueWords={null} />);
    expect(screen.getByText(/Tổng số từ đang được cập nhật/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bắt đầu ôn 50 từ/i })).toBeInTheDocument();
  });

  it("shows exact total and remainder for 63 due words (50 in round + 13 remaining)", () => {
    const words: VocabWordCard[] = Array.from({ length: 50 }, (_, idx) => ({
      id: idx + 1,
      word: `word-${idx + 1}`,
      meaning: `nghĩa ${idx + 1}`,
      partOfSpeech: "n",
      mastered: false,
    }));
    render(<ReviewTodayClient uid={uid} words={words} totalDueWords={63} />);
    expect(screen.getByText(/50 từ trong lượt này · còn 13 từ cho lượt sau/)).toBeInTheDocument();
  });

  it("never claims zero due words when loadError is true", () => {
    render(<ReviewTodayClient uid={uid} words={[]} totalDueWords={null} loadError />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Chưa tải được danh sách từ đến hạn/i);
    expect(screen.queryByText(/chưa có từ vựng nào đến hạn/i)).toBeNull();
  });
});
