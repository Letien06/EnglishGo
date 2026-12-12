import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PracticeSessionClient from "@/app/(app)/practice/session/[testId]/PracticeSessionClient";
import { practiceDraftKey } from "@/lib/practice-draft-storage";
import type { PracticeSessionView } from "@/lib/services/practice";

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/MobileNavigationMenu", () => ({ default: () => null }));

const uid = "learner-p015";
const sampleTest = {
  id: 42,
  externalId: "qa-42",
  title: "TOEIC Vol 1 - Test 1",
  type: "ETS",
  difficulty: null,
  duration: 4,
  totalQuestions: 2,
};

function makeSessionAt(serverNowMillis: number): PracticeSessionView {
  const startedAtMillis = 100_000;
  const expiresAtMillis = 340_000; // 4 minutes = 240_000ms
  return {
    test: sampleTest,
    config: { mode: "part", parts: [1], durationMinutes: 4, sessionKey: "practice-42-part-parts-1-time-4" },
    questions: [
      { id: 1, part: 1, skillType: "LISTENING", type: "MULTIPLE_CHOICE", content: "Q1", audioUrl: null, imageUrl: null, explanation: null, group: null },
      { id: 2, part: 1, skillType: "LISTENING", type: "MULTIPLE_CHOICE", content: "Q2", audioUrl: null, imageUrl: null, explanation: null, group: null },
    ],
    optionsByQuestionId: {
      1: [
        { id: 65, content: "Option A", correct: false },
        { id: 66, content: "Option B", correct: false },
        { id: 67, content: "Option C", correct: false },
        { id: 68, content: "Option D", correct: false },
      ],
      2: [
        { id: 69, content: "Option A2", correct: false },
        { id: 70, content: "Option B2", correct: false },
      ],
    },
    draftPayload: JSON.stringify({
      ownerUid: uid,
      answers: { 1: { selectedOptionId: 65, textResponse: null } },
      markedQuestionIds: [],
      currentQuestionIndex: 0,
      startedAtMillis,
      updatedAtMillis: 150_000,
    }),
    startedAtMillis,
    serverNowMillis,
    expiresAtMillis,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P0-15: expired session is strictly read-only against keyboard shortcuts and mutations", () => {
  it.each([340_000, 350_000])("blocks A-D, 1-4, M, arrows, and Space at serverNow=%i and submits untouched snapshot only when user clicks submit", async (serverNow) => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { attemptId: 777 } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.setSystemTime(serverNow);

    const session = makeSessionAt(serverNow);
    const key = practiceDraftKey(uid, session.config.sessionKey);
    localStorage.setItem(key, session.draftPayload);

    render(<PracticeSessionClient session={session} userUid={uid} />);
    expect(screen.getByText(/đã hết thời gian làm bài/i)).toBeInTheDocument();

    // Send every shortcut key while on expired screen
    for (const k of ["b", "B", "c", "d", "2", "3", "4", "m", "M", "ArrowRight", "ArrowLeft", " "]) {
      fireEvent.keyDown(window, { key: k });
    }

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    // Zero draft writes, zero auto-submits, untouched localStorage payload
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBe(session.draftPayload);

    // Explicit manual submit of old draft sends ONLY the original untouched answer (option 65, NOT 66/67/68)
    const submitBtn = screen.getByRole("button", { name: /Nộp bản nháp cũ/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn); // double click must be ignored
    await act(async () => {
      await Promise.resolve();
    });

    const submitCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submitCalls).toHaveLength(1);
    const body = JSON.parse(String((submitCalls[0][1] as RequestInit).body));
    expect(body.answers).toEqual([{ questionId: 1, selectedOptionId: 65, textResponse: null }]);
  });

  it("keeps session open at 339_999 ms (1ms left) and auto-submits exactly once when timer hits 0", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { attemptId: 778 } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.setSystemTime(339_999);

    render(<PracticeSessionClient session={makeSessionAt(339_999)} userUid={uid} />);
    expect(screen.queryByText(/đã hết thời gian làm bài/i)).toBeNull();
    expect(screen.getByText("00:00:01")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    const submitCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submitCalls).toHaveLength(1);
  });

  it.each([-600_000, 600_000])("handles %i ms client clock skew with 590s remaining without early submit", async (skew) => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { attemptId: 779 } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const session: PracticeSessionView = {
      ...makeSessionAt(500_000),
      startedAtMillis: 100_000,
      serverNowMillis: 500_000,
      expiresAtMillis: 1_090_000,
    };
    vi.setSystemTime(session.serverNowMillis + skew);

    render(<PracticeSessionClient session={session} userUid={uid} />);
    expect(screen.getByText("00:09:50")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(screen.getByText("00:09:49")).toBeInTheDocument();
    const submitCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/submit"));
    expect(submitCalls).toHaveLength(0);
  });
});
