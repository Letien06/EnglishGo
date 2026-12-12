import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DauToeicDifficultySession } from "@/types/dautoeic";

const mocks = vi.hoisted(() => ({
  getReadIdentity: vi.fn(),
  getMistakeSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/auth/session", () => ({ getReadIdentity: mocks.getReadIdentity }));
vi.mock("@/lib/services/mistake-review", () => ({ getMistakeSession: mocks.getMistakeSession }));
vi.mock("@/components/IntentLink", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/MobileNavigationMenu", () => ({ default: () => null }));
vi.mock("@/lib/use-practice-resume", () => ({
  usePracticeResume: () => ({ markInteraction: vi.fn(), resumeStatus: "" }),
}));

import MistakePracticePage from "@/app/(app)/review/practice/page";

function makeSession(part: number): DauToeicDifficultySession {
  return {
    part,
    level: 1,
    testId: "vol1-t1",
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
      transcript: "The man is reading a book.",
      translation: "Người đàn ông đang đọc sách.",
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
          optionA: "He is reading.",
          optionB: "He is running.",
          optionC: "He is sleeping.",
          optionD: "He is driving.",
          correctAnswer: "A",
          explanationVi: "Giải thích mẫu",
          explanationEn: null,
          difficultyLevel: 1,
          orderIndex: idx + 1,
          translationVi: "Bản dịch câu hỏi",
          vocabulary: null,
          answerTranslationVi: null,
        },
      ],
    })),
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  mocks.getReadIdentity.mockResolvedValue({ uid: "learner-p116" });
  mocks.getMistakeSession.mockImplementation(async (_uid: string, _skill: string, part: number) => makeSession(part));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P1-16: /review/practice preserves mode (fill, flip, bilingual, normal), part, and question across reload", () => {
  it.each([
    [1, "fill", "Điền từ"],
    [2, "flip", "Lật từ"],
    [3, "bilingual", "Song ngữ"],
    [4, "normal", "Bình thường"],
  ] as const)("listening Part %i preserves mode=%s after advancing question and reloading page from resulting URL", async (part, mode, buttonLabel) => {
    const startUrl = `/review/practice?skill=listening&part=${part}&testId=vol1-t1&run=qa&mode=normal&assist=50`;
    window.history.replaceState({}, "", startUrl);

    const firstRender = await MistakePracticePage({
      searchParams: Promise.resolve({ skill: "listening", part: String(part), testId: "vol1-t1", run: "qa", mode: "normal", assist: "50" }),
    });
    const view = render(firstRender);

    // Switch mode via UI button (if different from normal) then advance to question 2
    fireEvent.click(screen.getByRole("button", { name: buttonLabel }));
    fireEvent.click(screen.getByRole("button", { name: "Bài tiếp" }));

    const urlAfterClick = new URL(window.location.href);
    expect(urlAfterClick.searchParams.get("part")).toBe(String(part));
    expect(urlAfterClick.searchParams.get("mode")).toBe(mode);
    expect(urlAfterClick.searchParams.get("q")).toBe("1");
    expect(urlAfterClick.searchParams.get("assist")).toBe("50");

    // Simulate full F5 reload by unmounting and re-rendering the server page from the actual URL searchParams
    view.unmount();
    const reloadedParams = Object.fromEntries(urlAfterClick.searchParams.entries());
    const secondRender = await MistakePracticePage({ searchParams: Promise.resolve(reloadedParams) });
    render(secondRender);

    // Verify exact mode prop survived the server reload and question 2 (2/2) is shown without leaking answers
    expect(screen.getByText("2/2")).toBeInTheDocument();
    const modeNav = screen.getByRole("navigation", { name: "Chế độ luyện tập" });
    expect(within(modeNav).getByRole("button", { name: buttonLabel })).toHaveAttribute("aria-pressed", "true");
    if (mode === "flip") {
      expect(screen.getAllByRole("button", { name: "Lật từ" }).length).toBeGreaterThan(1);
    }
    expect(screen.queryByText("Giải thích mẫu")).toBeNull();
  });

  it.each([5, 6, 7])("reading Part %i preserves bilingual mode and safely clamps invalid/out-of-range q and invalid mode", async (part) => {
    const startUrl = `/review/practice?skill=reading&part=part${part}&testId=vol1-t1&run=qa&mode=bilingual&q=99`;
    window.history.replaceState({}, "", startUrl);

    const pageEl = await MistakePracticePage({
      searchParams: Promise.resolve({ skill: "reading", part: `part${part}`, testId: "vol1-t1", run: "qa", mode: "bilingual", q: "99" }),
    });
    const view = render(pageEl);
    expect(mocks.getMistakeSession).toHaveBeenCalledWith("learner-p116", "reading", part, 1, "vol1-t1");
    expect(screen.getByText("2/2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Song ngữ" })).toHaveAttribute("aria-pressed", "true");

    // Negative / decimal q and listening-only mode on reading fall back safely to q=0 and normal mode
    view.unmount();
    const fallbackEl = await MistakePracticePage({
      searchParams: Promise.resolve({ skill: "reading", part: String(part), testId: "vol1-t1", run: "qa", mode: "fill", q: "-3.5" }),
    });
    render(fallbackEl);
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bình thường" })).toHaveAttribute("aria-pressed", "true");
  });
});
