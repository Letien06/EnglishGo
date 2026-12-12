import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory store with realistic async tick yields + optimistic concurrency transactions
// so concurrent non-transactional getAll+batch writes genuinely exhibit lost updates,
// while transactional writes serialize cleanly.
const store = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  let txChain = Promise.resolve();

  function applyFieldValue(prev: unknown, next: unknown): unknown {
    if (next && typeof next === "object" && "operand" in (next as Record<string, unknown>)) {
      const op = Number((next as { operand?: unknown }).operand ?? 0);
      return (typeof prev === "number" ? prev : 0) + op;
    }
    return next;
  }

  function mergeDoc(path: string, data: Record<string, unknown>, merge: boolean) {
    const base = merge ? { ...(docs.get(path) ?? {}) } : {};
    for (const [k, v] of Object.entries(data)) {
      base[k] = applyFieldValue(base[k], v);
    }
    docs.set(path, base);
  }

  function makeSnap(path: string) {
    const value = docs.get(path);
    return {
      id: path.split("/").pop() ?? "",
      exists: value !== undefined,
      data: () => (value ? { ...value } : undefined),
      get: (field: string) => value?.[field],
    };
  }

  function makeDocRef(path: string) {
    return {
      __path: path,
      id: path.split("/").pop() ?? "",
      async get() {
        await Promise.resolve();
        return makeSnap(path);
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        await Promise.resolve();
        mergeDoc(path, data, Boolean(opts?.merge));
      },
    };
  }

  return {
    docs,
    reset() {
      docs.clear();
    },
    db: {
      collection(name: string) {
        return {
          doc(id: string) {
            return makeDocRef(`${name}/${id}`);
          },
        };
      },
      async getAll(...refs: Array<{ __path: string }>) {
        // Yield macrotask to let concurrent callers read overlapping stale snapshots
        await new Promise((resolve) => setTimeout(resolve, 2));
        return refs.map((ref) => makeSnap(ref.__path));
      },
      batch() {
        const ops: Array<() => void> = [];
        return {
          set(ref: { __path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            ops.push(() => mergeDoc(ref.__path, data, Boolean(opts?.merge)));
          },
          async commit() {
            await new Promise((resolve) => setTimeout(resolve, 2));
            for (const op of ops) op();
          },
        };
      },
      async runTransaction<T>(fn: (tx: {
        get: (ref: { __path: string }) => Promise<ReturnType<typeof makeSnap>>;
        set: (ref: { __path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => void;
      }) => Promise<T>): Promise<T> {
        let result!: T;
        const run = async () => {
          const writes: Array<() => void> = [];
          const tx = {
            async get(ref: { __path: string }) {
              await Promise.resolve();
              return makeSnap(ref.__path);
            },
            set(ref: { __path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
              writes.push(() => mergeDoc(ref.__path, data, Boolean(opts?.merge)));
            },
          };
          result = await fn(tx);
          for (const write of writes) write();
        };
        const next = txChain.then(run, run);
        txChain = next.then(() => undefined, () => undefined);
        await next;
        return result;
      },
    },
  };
});

vi.mock("@/lib/firestore/db", () => ({ adminDb: store.db }));
vi.mock("./rate-limit", () => ({ enforceDailyActionLimit: vi.fn() }));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    increment: (operand: number) => ({ __type: "increment", operand }),
  },
}));

import { recordContentQualityAttempt, questionQualityId } from "@/lib/services/content-quality";

beforeEach(() => {
  store.reset();
});

describe("P2-19: atomic/transactional content quality stats and idempotency", () => {
  it("records 30 unanswered blanks with questions=0, wrong=0, unanswered=30, riskScore=0, and no fake weakTag", async () => {
    const answers = Array.from({ length: 30 }, (_, i) => ({
      questionId: 101 + i,
      part: 5,
      weakTag: "",
      correct: false,
      unanswered: true,
      status: "UNANSWERED" as const,
    }));

    await recordContentQualityAttempt({
      attemptId: "att-30-blanks",
      testId: 42,
      submittedAtMillis: 1_000_000,
      elapsedMillis: 60_000,
      answers,
    });

    const summary = store.docs.get("contentQualitySummary/current");
    expect(summary?.questions).toBe(0);
    expect(summary?.wrong).toBe(0);
    expect(summary?.unanswered).toBe(30);

    const q101 = store.docs.get(`contentQuestionQuality/${questionQualityId(42, 101)}`);
    expect(q101?.attempts).toBe(0);
    expect(q101?.wrong).toBe(0);
    expect(q101?.unanswered).toBe(1);
    expect(q101?.riskScore).toBe(0);
    expect(q101?.weakTag).toBeUndefined();
  });

  it("records 15 correct, 10 incorrect, 5 unanswered accurately in summary and per-question docs", async () => {
    const answers = [
      ...Array.from({ length: 15 }, (_, i) => ({
        questionId: 200 + i,
        part: 5,
        weakTag: "part-5-tense",
        correct: true,
        unanswered: false,
        status: "CORRECT" as const,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        questionId: 220 + i,
        part: 5,
        weakTag: "part-5-verb",
        correct: false,
        unanswered: false,
        status: "INCORRECT" as const,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        questionId: 240 + i,
        part: 5,
        weakTag: "",
        correct: false,
        unanswered: true,
        status: "UNANSWERED" as const,
      })),
    ];

    await recordContentQualityAttempt({
      attemptId: "att-mixed-30",
      testId: 42,
      submittedAtMillis: 1_000_500,
      elapsedMillis: 180_000,
      answers,
    });

    const summary = store.docs.get("contentQualitySummary/current");
    expect(summary?.correct).toBe(15);
    expect(summary?.wrong).toBe(10);
    expect(summary?.unanswered).toBe(5);
    expect(summary?.questions).toBe(25);
  });

  it("preserves all 20 concurrent updates on the same question (8 correct, 7 wrong, 5 blanks) without lost updates", async () => {
    const outcomes: Array<"CORRECT" | "INCORRECT" | "UNANSWERED"> = [
      ...Array(8).fill("CORRECT"),
      ...Array(7).fill("INCORRECT"),
      ...Array(5).fill("UNANSWERED"),
    ];

    await Promise.all(
      outcomes.map((status, idx) =>
        recordContentQualityAttempt({
          attemptId: `concurrent-${idx}`,
          testId: 99,
          submittedAtMillis: 2_000_000 + idx,
          elapsedMillis: 10_000,
          answers: [
            {
              questionId: 501,
              part: 5,
              weakTag: status === "UNANSWERED" ? "" : "part-5-preposition",
              correct: status === "CORRECT",
              unanswered: status === "UNANSWERED",
              status,
            },
          ],
        }),
      ),
    );

    const q = store.docs.get(`contentQuestionQuality/${questionQualityId(99, 501)}`);
    expect(q?.attempts).toBe(15);
    expect(q?.correct).toBe(8);
    expect(q?.wrong).toBe(7);
    expect(q?.unanswered).toBe(5);
  });

  it("preserves existing correct, wrong, weakTag, and riskScore when a blank answer arrives on a question with history", async () => {
    await recordContentQualityAttempt({
      attemptId: "att-history-1",
      testId: 55,
      submittedAtMillis: 3_000_000,
      elapsedMillis: 15_000,
      answers: [
        {
          questionId: 777,
          part: 5,
          weakTag: "part-5-word-form",
          correct: false,
          unanswered: false,
          status: "INCORRECT",
        },
      ],
    });
    const before = { ...(store.docs.get(`contentQuestionQuality/${questionQualityId(55, 777)}`) ?? {}) };

    await recordContentQualityAttempt({
      attemptId: "att-history-blank",
      testId: 55,
      submittedAtMillis: 3_010_000,
      elapsedMillis: 15_000,
      answers: [
        {
          questionId: 777,
          part: 5,
          weakTag: "",
          correct: false,
          unanswered: true,
          status: "UNANSWERED",
        },
      ],
    });

    const after = store.docs.get(`contentQuestionQuality/${questionQualityId(55, 777)}`);
    expect(after?.attempts).toBe(before.attempts);
    expect(after?.correct).toBe(before.correct);
    expect(after?.wrong).toBe(before.wrong);
    expect(after?.weakTag).toBe("part-5-word-form");
    expect(after?.riskScore).toBe(before.riskScore);
    expect(after?.unanswered).toBe(1);
  });

  it("is strictly idempotent when the same attemptId event is replayed twice", async () => {
    const payload = {
      attemptId: "att-replay-42",
      testId: 77,
      submittedAtMillis: 4_000_000,
      elapsedMillis: 20_000,
      answers: [
        {
          questionId: 888,
          part: 6,
          weakTag: "part-6-cohesion",
          correct: false,
          unanswered: false,
          status: "INCORRECT" as const,
        },
      ],
    };

    await recordContentQualityAttempt(payload);
    await recordContentQualityAttempt(payload);

    const summary = store.docs.get("contentQualitySummary/current");
    const q = store.docs.get(`contentQuestionQuality/${questionQualityId(77, 888)}`);
    expect(summary?.attempts).toBe(1);
    expect(summary?.questions).toBe(1);
    expect(summary?.wrong).toBe(1);
    expect(q?.attempts).toBe(1);
    expect(q?.wrong).toBe(1);
  });
});
