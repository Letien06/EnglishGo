import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ListeningHero from "@/app/(app)/listen/_components/ListeningHero";
import ListenPracticeClient from "@/app/(app)/listen/practice/ListenPracticeClient";
import ReadPracticeClient from "@/app/(app)/read/practice/ReadPracticeClient";
import PracticeTestLauncher from "@/app/(app)/practice/PracticeTestLauncher";
import PracticeSessionClient from "@/app/(app)/practice/session/[testId]/PracticeSessionClient";
import { practiceDraftKey } from "@/lib/practice-draft-storage";
import type { PracticeSessionView } from "@/lib/services/practice";
import type { DauToeicDifficultySession } from "@/types/dautoeic";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/app/(app)/listen/_components/useListeningStreak", () => ({ default: () => null }));
vi.mock("@/lib/use-practice-resume", () => ({
  usePracticeResume: () => ({ markInteraction: vi.fn(), resumeStatus: "" }),
}));
vi.mock("@/components/MobileNavigationMenu", () => ({ default: () => null }));

const uid = "learner-qa";
const test = {
  id: 42, externalId: "qa", title: "Test 42", type: "QA", difficulty: null,
  duration: 120, totalQuestions: 200,
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () =>
    new Response(JSON.stringify({ success: false, error: "simulated failure" }), { status: 503 }),
  ));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["part", "exam"])("finds the learner's saved %s draft in Đang làm dở", (mode) => {
  const key = mode === "part" ? "practice-42-part-parts-1-time-4" : "practice-42-exam-parts-1-2-3-4-5-6-7-time-120";
  const now = Date.now();
  localStorage.setItem(practiceDraftKey(uid, key), JSON.stringify({
    ownerUid: uid, answers: { 1: { selectedOptionId: 65 } },
    startedAtMillis: now - 50000, updatedAtMillis: now - 40000,
  }));
  render(<PracticeTestLauncher tests={[test]} userUid={uid} />);
  fireEvent.click(screen.getByRole("button", { name: "Đang làm dở" }));
  expect(screen.queryByRole("button", { name: "Làm tiếp" })).toBeInTheDocument();
});

it.each([1, 5])("opens the mistake session for a completed Part %i with two errors", (part) => {
  const skill = part === 5 ? "reading" : "listening";
  const entry = {
    testId: "vol1", testName: "Test", setName: "Vol 1", part,
    questionCount: 6, itemCount: 6, done: 6, correct: 4, wrong: 2, nextIndex: 0,
  };
  render(<ListeningHero tests={[entry]} part={part} skill={skill} authenticated progressReady />);
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: /Ôn câu sai/ });
  const url = new URL(link.href);
  expect(url.pathname).toBe("/review/practice");
  expect(url.searchParams.get("skill")).toBe(skill);
  expect(url.searchParams.get("part")).toBe(String(part));
  expect(url.searchParams.get("testId")).toBe(entry.testId);
});

function answerOffline(part: number, review: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const session: DauToeicDifficultySession = {
    part, level: 1, title: "Test", total: 1,
    items: [{
      id: "item", part, level: 1, itemType: null, errorRate: null, totalAttempts: null,
      wrongCount: null, audioUrl: null, imageUrl: null, transcript: null, translation: null,
      vocabulary: null,
      questions: [{
        id: "q", part, questionNumber: 1, questionText: "Choose", section: null,
        testId: null, passageId: null, passageText: null, audioUrl: null, imageUrl: null,
        optionA: "apple", optionB: "banana", optionC: "pear", optionD: "strawberry",
        correctAnswer: "B", explanationVi: null, explanationEn: null, difficultyLevel: 1,
        orderIndex: 1, translationVi: null, vocabulary: null, answerTranslationVi: null,
      }],
    }],
  };
  const props = {
    session, partId: "part" + part, partNum: part, level: 1, mode: "normal",
    userLoggedIn: true, initialIndex: 0, userUid: uid, reviewRun: review ? "qa-review" : undefined,
  };
  render(part === 1 ? <ListenPracticeClient {...props} assist={0} /> : <ReadPracticeClient {...props} />);
  fireEvent.click(screen.getByLabelText(review ? "Đáp án B" : "Đáp án A"));
  expect(screen.getByRole("status")).toHaveTextContent("1 câu đang chờ lưu");
  expect(fetch).not.toHaveBeenCalled();
}

it.each([1, 5])("does not declare progress saved while the last Part %i answer is pending", (part) => {
  answerOffline(part, false);
  expect(screen.queryByText(/Tiến độ đã được ghi nhận/)).toBeNull();
});

it.each([1, 5])("does not declare a Part %i mistake removed before sync", (part) => {
  answerOffline(part, true);
  expect(screen.queryByText(/đã được gỡ khỏi danh sách sai/)).toBeNull();
});

it.each([0, 600000])("keeps the exam open with %i ms clock skew and 590 seconds left", async (drift) => {
  const session: PracticeSessionView = {
    test,
    config: { mode: "part", parts: [5], durationMinutes: 18, sessionKey: "practice-42-part-parts-5-time-18" },
    questions: [{
      id: 1, part: 5, skillType: "READING", type: "MULTIPLE_CHOICE", content: "Choose one",
      audioUrl: null, imageUrl: null, explanation: null, group: null,
    }],
    optionsByQuestionId: { 1: [
      { id: 65, content: "Answer A", correct: false },
      { id: 66, content: "Answer B", correct: false },
    ] },
    draftPayload: "{}", startedAtMillis: 10000, serverNowMillis: 500000, expiresAtMillis: 1090000,
  };
  vi.setSystemTime(session.serverNowMillis + drift);
  render(<PracticeSessionClient session={session} userUid={uid} />);
  expect(screen.getByText("00:09:50")).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
  const submits = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/submit"));
  expect(submits).toHaveLength(0);
});
