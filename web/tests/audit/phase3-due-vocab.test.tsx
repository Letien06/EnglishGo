import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockProgressRow = {
  id: string;
  uid?: string;
  wordId?: number;
  setId?: number;
  status?: string;
  nextReviewAtMillis?: number;
  interval?: number;
  easeFactor?: number;
  repetitions?: number;
};

type MockWordRow = {
  id: number;
  setId?: number;
  word: string;
  meaning: string;
  status?: string;
  deletedAtMillis?: number | null;
};

const state = vi.hoisted(() => ({
  uid: "learner-p118",
  progressRows: [] as MockProgressRow[],
  wordRows: new Map<number, MockWordRow>(),
  profileDoc: {} as Record<string, unknown>,
  failCount: false,
  failList: false,
}));

function makeSnapshotDoc(id: string, data: Record<string, unknown> | undefined) {
  return {
    id,
    exists: data !== undefined,
    data: () => data,
  };
}

function makeProgressQuery(
  rows: MockProgressRow[],
  filters: Array<(r: MockProgressRow) => boolean> = [],
  ordered = false,
  cursorDoc: { id: string; data: () => Record<string, unknown> | undefined } | null = null,
  limitCount: number | null = null,
) {
  const execute = () => {
    let result = rows.filter((row) => filters.every((fn) => fn(row)));
    if (ordered) {
      result = [...result].sort((a, b) => {
        const diff = (a.nextReviewAtMillis ?? Number.MAX_SAFE_INTEGER) - (b.nextReviewAtMillis ?? Number.MAX_SAFE_INTEGER);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
    }
    if (cursorDoc) {
      const cData = cursorDoc.data() ?? {};
      const cTime = typeof cData.nextReviewAtMillis === "number" ? cData.nextReviewAtMillis : Number.MAX_SAFE_INTEGER;
      const idx = result.findIndex(
        (r) =>
          (r.nextReviewAtMillis ?? Number.MAX_SAFE_INTEGER) > cTime ||
          ((r.nextReviewAtMillis ?? Number.MAX_SAFE_INTEGER) === cTime && r.id.localeCompare(cursorDoc.id) > 0),
      );
      result = idx === -1 ? [] : result.slice(idx);
    }
    if (limitCount != null) {
      result = result.slice(0, limitCount);
    }
    return result;
  };

  const query = {
    where(field: string, op: string, value: unknown) {
      return makeProgressQuery(
        rows,
        [
          ...filters,
          (row) => {
            const v = (row as Record<string, unknown>)[field];
            if (op === "<=") return typeof v === "number" && typeof value === "number" && v <= value;
            if (op === "==") return v === value;
            if (op === "in" && Array.isArray(value)) return value.includes(v);
            return true;
          },
        ],
        ordered,
        cursorDoc,
        limitCount,
      );
    },
    orderBy() {
      return makeProgressQuery(rows, filters, true, cursorDoc, limitCount);
    },
    startAfter(doc: { id: string; data: () => Record<string, unknown> | undefined }) {
      return makeProgressQuery(rows, filters, ordered, doc, limitCount);
    },
    limit(n: number) {
      return makeProgressQuery(rows, filters, ordered, cursorDoc, n);
    },
    count() {
      return {
        async get() {
          if (state.failCount) throw new Error("Simulated count aggregation failure");
          const matched = execute();
          return { data: () => ({ count: matched.length }) };
        },
      };
    },
    async get() {
      if (state.failList) throw new Error("Simulated Firestore query failure");
      const matched = execute();
      return {
        docs: matched.map((row) => makeSnapshotDoc(row.id, row as unknown as Record<string, unknown>)),
      };
    },
  };
  return query;
}

const mockDb = vi.hoisted(() => ({
  collection(name: string) {
    if (name === "users") {
      return {
        doc(uid: string) {
          return {
            async get() {
              return makeSnapshotDoc(uid, state.profileDoc);
            },
            collection(sub: string) {
              if (sub === "userVocabProgress") {
                return makeProgressQuery(state.progressRows);
              }
              return {
                doc: () => ({ async get() { return makeSnapshotDoc("empty", undefined); } }),
                where: () => ({ get: async () => ({ docs: [] }) }),
                get: async () => ({ docs: [] }),
              };
            },
          };
        },
      };
    }
    if (name === "vocabWords") {
      return {
        doc(id: string) {
          return { __collection: "vocabWords", id };
        },
      };
    }
    return {
      doc: (id: string) => ({ __collection: name, id }),
      where: () => ({ get: async () => ({ docs: [] }) }),
    };
  },
  async getAll(...refs: Array<{ __collection?: string; id: string }>) {
    return refs.map((ref) => {
      const idNum = Number(ref.id);
      const word = state.wordRows.get(idNum);
      return makeSnapshotDoc(ref.id, word as unknown as Record<string, unknown> | undefined);
    });
  },
}));

vi.mock("@/lib/firestore/db", () => ({ adminDb: mockDb }));
vi.mock("@/lib/services/dautoeic-vocab", () => ({
  findDriveVocabSet: vi.fn(async () => null),
  findDriveVocabWords: vi.fn(async () => null),
  findDriveVocabWordsByIds: vi.fn(async () => new Map()),
  listDriveVocabSets: vi.fn(async () => []),
}));
vi.mock("@/lib/server-cache", () => ({
  readServerCache: async <T,>(fn: () => Promise<T>) => fn(),
}));
vi.mock("@/lib/services/study-activity", () => ({
  getStoredStudyStreakSummary: vi.fn(async () => null),
  getStudyStreak: vi.fn(async () => ({ streakDays: 0, longestStreakDays: 0 })),
  recordStudyActivity: vi.fn(),
  studyActivityDayRef: vi.fn(),
  writeStudyActivityInTransaction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/lib/vocab-review-queue", () => ({
  useVocabReviewQueue: () => ({ pending: 0, syncing: false, lastError: null, retry: vi.fn(), online: true }),
}));

import { getReviewSession } from "@/lib/services/vocab";
import { getDashboardView } from "@/lib/services/dashboard";
import ReviewTodayClient from "@/app/(app)/vocab/review/ReviewTodayClient";

function seedValidWords(count: number, now = Date.now()) {
  state.progressRows = [];
  state.wordRows = new Map();
  for (let i = 1; i <= count; i++) {
    state.progressRows.push({
      id: String(i),
      uid: state.uid,
      wordId: i,
      setId: 1,
      status: "REVIEWING",
      nextReviewAtMillis: now - (count - i + 1) * 1000,
    });
    state.wordRows.set(i, {
      id: i,
      setId: 1,
      word: `word-${i}`,
      meaning: `nghĩa ${i}`,
      status: "PUBLISHED",
      deletedAtMillis: null,
    });
  }
}

beforeEach(() => {
  state.progressRows = [];
  state.wordRows = new Map();
  state.profileDoc = { displayName: "An", vocabDueWords: 30 };
  state.failCount = false;
  state.failList = false;
  vi.stubGlobal("React", React);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P1-18: due vocabulary pagination backfill and honest total count", () => {
  it.each([0, 1, 49, 50, 51, 63, 100, 240, 1000])(
    "returns min(50, total) cards and exact totalDueWords for %i valid due words",
    async (count) => {
      seedValidWords(count);
      const session = await getReviewSession(state.uid, 50);
      expect(session.words).toHaveLength(Math.min(50, count));
      expect(session.totalDueWords).toBe(count);
    },
  );

  it("loads the 51st valid word when the first 50 word docs were deleted", async () => {
    seedValidWords(51);
    for (let i = 1; i <= 50; i++) {
      state.wordRows.delete(i);
    }
    const session = await getReviewSession(state.uid, 50);
    expect(session.words).toHaveLength(1);
    expect(session.words[0].id).toBe(51);
    expect(session.totalDueWords).toBe(1);
  });

  it("paginates past 100 legacy/ineligible rows (missing status) to load the 101st valid word", async () => {
    const now = Date.now();
    seedValidWords(101, now);
    for (let i = 0; i < 100; i++) {
      delete state.progressRows[i].status; // legacy row missing status
    }
    const session = await getReviewSession(state.uid, 50);
    expect(session.words).toHaveLength(1);
    expect(session.words[0].id).toBe(101);
    expect(session.totalDueWords).toBe(1);
  });

  it("loads 50 words and never reports stale profile (30), round size (50), or page limit (100) when count fails on 240 words", async () => {
    seedValidWords(240);
    state.failCount = true;
    state.profileDoc = { displayName: "An", vocabDueWords: 30 };

    const [session, dashboard] = await Promise.all([
      getReviewSession(state.uid, 50),
      getDashboardView(state.uid),
    ]);

    expect(session.words).toHaveLength(50);
    expect(session.totalDueWords).toBeNull();
    expect(dashboard.dueVocabWords).toBeUndefined();

    render(<ReviewTodayClient uid={state.uid} words={session.words} totalDueWords={session.totalDueWords} />);
    expect(screen.getByText(/Đã tải 50 từ cho lượt ôn này\. Tổng số từ đang được cập nhật\./i)).toBeInTheDocument();
    expect(screen.queryByText(/\b30\s*từ\b/i)).toBeNull();
    expect(screen.queryByText(/\b100\s*từ\b/i)).toBeNull();
  });

  it("verifies all 63 playable words when count fails on 63 due words and renders 63 total / 13 remaining", async () => {
    seedValidWords(63);
    state.failCount = true;

    const session = await getReviewSession(state.uid, 50);
    expect(session.words).toHaveLength(50);
    expect(session.totalDueWords).toBe(63);

    render(<ReviewTodayClient uid={state.uid} words={session.words} totalDueWords={session.totalDueWords} />);
    expect(screen.getByText(/50 từ trong lượt này · còn 13 từ cho lượt sau/i)).toBeInTheDocument();
  });

  it("renders a retry button and never claims 0 due words when loading due vocabulary fails", async () => {
    state.failList = true;
    await expect(getReviewSession(state.uid, 50)).rejects.toThrow(/Simulated Firestore query failure/);

    render(<ReviewTodayClient uid={state.uid} words={[]} totalDueWords={null} loadError />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thử lại/i })).toBeInTheDocument();
    expect(screen.queryByText(/chưa có từ vựng nào đến hạn/i)).toBeNull();
  });
});
