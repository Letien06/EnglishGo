import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PracticeSessionClient from "@/app/(app)/practice/session/[testId]/PracticeSessionClient";
import PracticeTestLauncher, { type PracticeDraftSummary } from "@/app/(app)/practice/PracticeTestLauncher";
import { practiceDraftKey, readPracticeDraft } from "@/lib/practice-draft-storage";
import type { PracticeSessionView } from "@/lib/services/practice";

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/MobileNavigationMenu", () => ({ default: () => null }));

const uid = "learner-p014";
const sampleTest = {
  id: 42,
  externalId: "qa-42",
  title: "TOEIC Vol 1 - Test 1",
  type: "ETS",
  difficulty: null,
  duration: 120,
  totalQuestions: 200,
};

function makeExpiredSession(startedAtMillis = 100_000): PracticeSessionView {
  return {
    test: sampleTest,
    config: { mode: "part", parts: [5], durationMinutes: 18, sessionKey: "practice-42-part-parts-5-time-18" },
    questions: Array.from({ length: 10 }, (_, idx) => ({
      id: idx + 1,
      part: 5,
      skillType: "READING" as const,
      type: "MULTIPLE_CHOICE",
      content: `Question ${idx + 1}`,
      audioUrl: null,
      imageUrl: null,
      explanation: null,
      group: null,
    })),
    optionsByQuestionId: Object.fromEntries(
      Array.from({ length: 10 }, (_, idx) => [
        idx + 1,
        [
          { id: idx * 4 + 1, content: "A", correct: false },
          { id: idx * 4 + 2, content: "B", correct: false },
        ],
      ]),
    ),
    draftPayload: JSON.stringify({
      ownerUid: uid,
      answers: { 1: { selectedOptionId: 1, textResponse: null } },
      markedQuestionIds: [1],
      currentQuestionIndex: 0,
      startedAtMillis,
      updatedAtMillis: startedAtMillis + 50_000,
    }),
    startedAtMillis,
    serverNowMillis: startedAtMillis + 19 * 60_000,
    expiresAtMillis: startedAtMillis + 18 * 60_000,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("React", React);
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P0-14: restart via POST endpoint and clean URL without reset=1", () => {
  it("restarts an expired session via POST /restart, navigates to a clean URL without reset=1, and blocks double clicks", async () => {
    const expiredA = makeExpiredSession(100_000);
    localStorage.setItem(practiceDraftKey(uid, expiredA.config.sessionKey), expiredA.draftPayload);

    let resolveRestart!: (res: Response) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveRestart = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<PracticeSessionClient session={expiredA} userUid={uid} />);
    const restartBtn = screen.getByRole("button", { name: /Làm lại từ đầu/i });
    fireEvent.click(restartBtn);
    fireEvent.click(restartBtn);

    // Wait one microtask for draftQueue.pause() to settle, then verify strictly 1 POST /restart call
    await waitFor(() => {
      const restartCalls = fetchMock.mock.calls.filter(([url, init]) =>
        String(url).includes("/api/practice/tests/42/restart") && (init as RequestInit)?.method === "POST",
      );
      expect(restartCalls).toHaveLength(1);
    });
    const submitCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submitCalls).toHaveLength(0);

    // Local draft A is still preserved until server confirms restart
    expect(localStorage.getItem(practiceDraftKey(uid, expiredA.config.sessionKey))).not.toBeNull();

    await act(async () => {
      resolveRestart(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              testId: 42,
              sessionKey: expiredA.config.sessionKey,
              startedAtMillis: 2_000_000,
              expiresAtMillis: 2_000_000 + 18 * 60_000,
            },
          }),
          { status: 200 },
        ),
      );
    });

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledTimes(1));
    const navigatedUrl = String(routerMock.replace.mock.calls[0][0]);
    expect(navigatedUrl).toContain("/practice/session/42?");
    expect(navigatedUrl).not.toContain("reset=1");
    expect(localStorage.getItem(practiceDraftKey(uid, expiredA.config.sessionKey))).toBeNull();
  });

  it("keeps expired draft A intact and shows retry message when POST /restart fails offline", async () => {
    const expiredA = makeExpiredSession(100_000);
    localStorage.setItem(practiceDraftKey(uid, expiredA.config.sessionKey), expiredA.draftPayload);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));

    render(<PracticeSessionClient session={expiredA} userUid={uid} />);
    fireEvent.click(screen.getByRole("button", { name: /Làm lại từ đầu/i }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/không thể tạo lại|thử lại/i));
    expect(localStorage.getItem(practiceDraftKey(uid, expiredA.config.sessionKey))).toBe(expiredA.draftPayload);
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("restarts an expired draft from PracticeTestLauncher via POST /restart and navigates to clean URL without reset=1", async () => {
    const expiredDraft: PracticeDraftSummary = {
      sessionKey: "practice-42-part-parts-5-time-18",
      testId: 42,
      mode: "part",
      parts: [5],
      durationMinutes: 18,
      answeredCount: 3,
      startedAtMillis: 100_000,
      expiresAtMillis: 100_000 + 18 * 60_000,
      updatedAtMillis: 150_000,
      status: "EXPIRED",
      source: "server",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            testId: 42,
            sessionKey: expiredDraft.sessionKey,
            startedAtMillis: 2_000_000,
            expiresAtMillis: 2_000_000 + 18 * 60_000,
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <PracticeTestLauncher
        tests={[sampleTest]}
        userUid={uid}
        serverDrafts={[expiredDraft]}
        serverNowMillis={100_000 + 20 * 60_000}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));

    await waitFor(() => expect(routerMock.push).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/practice/tests/42/restart",
      expect.objectContaining({ method: "POST" }),
    );
    const navigated = String(routerMock.push.mock.calls[0][0]);
    expect(navigated).toContain("/practice/session/42?");
    expect(navigated).not.toContain("reset=1");
  });

  it("preserves all 10 answers, marked state, current question, and expiry across two reloads of session B", () => {
    const sessionB: PracticeSessionView = {
      ...makeExpiredSession(2_000_000),
      draftPayload: "{}",
      startedAtMillis: 2_000_000,
      serverNowMillis: 2_010_000,
      expiresAtMillis: 2_000_000 + 18 * 60_000,
    };
    const savedAnswers = Object.fromEntries(
      Array.from({ length: 10 }, (_, idx) => [String(idx + 1), { selectedOptionId: idx * 4 + 1, textResponse: null }]),
    );
    const payloadB = JSON.stringify({
      ownerUid: uid,
      answers: savedAnswers,
      markedQuestionIds: [2, 7],
      currentQuestionIndex: 5,
      startedAtMillis: sessionB.startedAtMillis,
      updatedAtMillis: 2_020_000,
    });
    localStorage.setItem(practiceDraftKey(uid, sessionB.config.sessionKey), payloadB);

    // Simulate two consecutive reloads reading session B
    for (let reload = 0; reload < 2; reload++) {
      const merged = JSON.parse(readPracticeDraft(uid, sessionB.config.sessionKey, "{}", sessionB.startedAtMillis));
      expect(Object.keys(merged.answers)).toHaveLength(10);
      expect(merged.markedQuestionIds).toEqual([2, 7]);
      expect(merged.currentQuestionIndex).toBe(5);
      expect(merged.startedAtMillis).toBe(2_000_000);
    }
  });
});
