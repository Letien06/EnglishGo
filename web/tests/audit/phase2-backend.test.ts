import { beforeEach, describe, expect, it, vi } from "vitest";

const firestoreMocks = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  const batches: Array<Array<{ path: string; data: Record<string, unknown> }>> = [];

  function applyIncrement(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...existing };
    for (const [key, value] of Object.entries(incoming)) {
      if (value && typeof value === "object" && "__increment" in value) {
        const prev = typeof next[key] === "number" ? (next[key] as number) : 0;
        next[key] = prev + Number((value as { __increment: number }).__increment);
      } else {
        next[key] = value;
      }
    }
    return next;
  }

  return { docs, batches, applyIncrement };
});

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    increment: (n: number) => ({ __increment: n }),
    serverTimestamp: () => 0,
  },
}));

vi.mock("@/lib/firestore/db", () => ({
  adminDb: {
    collection: (col: string) => ({
      doc: (id: string) => ({ path: `${col}/${id}` }),
    }),
    getAll: async (...refs: Array<{ path: string }>) =>
      refs.map((ref) => ({
        exists: firestoreMocks.docs.has(ref.path),
        data: () => firestoreMocks.docs.get(ref.path),
      })),
    batch: () => {
      const ops: Array<{ path: string; data: Record<string, unknown> }> = [];
      return {
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          ops.push({ path: ref.path, data });
        },
        commit: async () => {
          firestoreMocks.batches.push(ops);
          for (const op of ops) {
            const current = firestoreMocks.docs.get(op.path) ?? {};
            firestoreMocks.docs.set(op.path, firestoreMocks.applyIncrement(current, op.data));
          }
        },
      };
    },
    runTransaction: async <T,>(
      fn: (tx: {
        get: (ref: { path: string }) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
        set: (ref: { path: string }, data: Record<string, unknown>) => void;
      }) => Promise<T>,
    ): Promise<T> => {
      const ops: Array<{ path: string; data: Record<string, unknown> }> = [];
      const tx = {
        get: async (ref: { path: string }) => ({
          exists: firestoreMocks.docs.has(ref.path),
          data: () => firestoreMocks.docs.get(ref.path),
        }),
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          ops.push({ path: ref.path, data });
        },
      };
      const result = await fn(tx);
      firestoreMocks.batches.push(ops);
      for (const op of ops) {
        const current = firestoreMocks.docs.get(op.path) ?? {};
        firestoreMocks.docs.set(op.path, firestoreMocks.applyIncrement(current, op.data));
      }
      return result;
    },
  },
}));

import { recordContentQualityAttempt, questionQualityId } from "@/lib/services/content-quality";
import { parsePracticePartParam, formatPracticePartParam } from "@/lib/practice-part-param";
import { getPracticeDraftStatus, remainingPracticeMillis } from "@/lib/practice-draft-status";

beforeEach(() => {
  firestoreMocks.docs.clear();
  firestoreMocks.batches.length = 0;
});

describe("P2-13: content quality distinguishes CORRECT, INCORRECT, and UNANSWERED", () => {
  it("does not count 30 unanswered blanks as 30 wrong answers or inflate riskScore", async () => {
    const blanks = Array.from({ length: 30 }, (_, idx) => ({
      questionId: idx + 1,
      part: 5,
      weakTag: "",
      correct: false,
      unanswered: true,
    }));

    await recordContentQualityAttempt({
      testId: 42,
      submittedAtMillis: 1_000_000,
      elapsedMillis: 60_000,
      answers: blanks,
    });

    const summary = firestoreMocks.docs.get("contentQualitySummary/current");
    expect(summary?.wrong ?? 0).toBe(0);
    expect(summary?.correct ?? 0).toBe(0);
    expect(summary?.unanswered).toBe(30);

    const q1 = firestoreMocks.docs.get(`contentQuestionQuality/${questionQualityId(42, 1)}`);
    expect(q1?.wrong ?? 0).toBe(0);
    expect(q1?.attempts ?? 0).toBe(0);
    expect(q1?.unanswered).toBe(1);
    expect(q1?.riskScore ?? 0).toBe(0);
  });

  it("accurately splits 15 correct, 10 incorrect, and 5 unanswered answers", async () => {
    const answers = [
      ...Array.from({ length: 15 }, (_, idx) => ({
        questionId: idx + 1,
        part: 5,
        weakTag: "part-5-grammar",
        correct: true,
        unanswered: false,
      })),
      ...Array.from({ length: 10 }, (_, idx) => ({
        questionId: idx + 16,
        part: 5,
        weakTag: "part-5-verb-form",
        correct: false,
        unanswered: false,
      })),
      ...Array.from({ length: 5 }, (_, idx) => ({
        questionId: idx + 26,
        part: 5,
        weakTag: "",
        correct: false,
        unanswered: true,
      })),
    ];

    await recordContentQualityAttempt({
      testId: 42,
      submittedAtMillis: 1_000_000,
      elapsedMillis: 120_000,
      answers,
    });

    const summary = firestoreMocks.docs.get("contentQualitySummary/current");
    expect(summary?.correct).toBe(15);
    expect(summary?.wrong).toBe(10);
    expect(summary?.unanswered).toBe(5);
    expect(summary?.questions).toBe(25);
  });
});

describe("P1-10 & P0-09 helpers", () => {
  it("parses both numeric and legacy part-prefixed query params for all 7 Parts", () => {
    for (const p of [1, 2, 3, 4]) {
      expect(parsePracticePartParam(String(p), "listening")).toBe(p);
      expect(parsePracticePartParam(`part${p}`, "listening")).toBe(p);
    }
    for (const p of [5, 6, 7]) {
      expect(parsePracticePartParam(String(p), "reading")).toBe(p);
      expect(parsePracticePartParam(`part${p}`, "reading")).toBe(p);
    }
    expect(parsePracticePartParam("part6", "listening")).toBe(1);
    expect(parsePracticePartParam("part2", "reading")).toBe(5);
    expect(formatPracticePartParam(6, "/review/practice")).toBe("6");
    expect(formatPracticePartParam(6, "/read/practice")).toBe("part6");
  });

  it("classifies draft ACTIVE before deadline and EXPIRED at or after deadline", () => {
    const started = 100_000;
    const durationMin = 4; // expires at 340_000
    expect(getPracticeDraftStatus(started, durationMin, 150_000)).toBe("ACTIVE");
    expect(remainingPracticeMillis(started, durationMin, 150_000)).toBe(190_000);
    expect(getPracticeDraftStatus(started, durationMin, 340_000)).toBe("EXPIRED");
    expect(getPracticeDraftStatus(started, durationMin, 350_000)).toBe("EXPIRED");
    expect(remainingPracticeMillis(started, durationMin, 350_000)).toBe(0);
  });
});
