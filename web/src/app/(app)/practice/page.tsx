import Link from "@/components/IntentLink";
import { findTests, getHistory } from "@/lib/services/practice";
import PracticeTestLauncher, { type PracticeDraftSummary, type PracticeTestUserStat } from "./PracticeTestLauncher";
import PracticePageHeading from "./PracticePageHeading";
import styles from "../listen/_components/listening.module.css";
import { getReadIdentity } from "@/lib/auth/session";
import { adminDb } from "@/lib/firestore/db";
import { getPracticeDraftStatus, practiceDraftExpiresAt } from "@/lib/practice-draft-status";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function readServerDrafts(uid: string): Promise<{ drafts: PracticeDraftSummary[]; serverNowMillis: number }> {
  const serverNowMillis = Date.now();
  try {
    const snap = await adminDb
      .collection("users")
      .doc(uid)
      .collection("practiceDrafts")
      .orderBy("updatedAtMillis", "desc")
      .limit(50)
      .get();
    const result: PracticeDraftSummary[] = [];
    for (const doc of snap.docs) {
      const data = doc.data() ?? {};
      const testId = typeof data.testId === "number" && Number.isInteger(data.testId) ? data.testId : null;
      if (testId == null) continue;
      const mode = data.mode === "part" ? "part" : "exam";
      const parts = Array.isArray(data.parts)
        ? data.parts.filter((part): part is number => typeof part === "number" && Number.isInteger(part) && part >= 1 && part <= 7)
        : [1, 2, 3, 4, 5, 6, 7];
      const safeParts = parts.length ? parts : [1, 2, 3, 4, 5, 6, 7];
      const durationMinutes = typeof data.durationMinutes === "number" && Number.isFinite(data.durationMinutes) && data.durationMinutes >= 1 ? data.durationMinutes : 120;
      const sessionKey =
        typeof data.sessionKey === "string" && data.sessionKey.trim()
          ? data.sessionKey.trim()
          : `practice-${testId}-${mode}-parts-${safeParts.join("-")}-time-${durationMinutes}`;
      const startedAtMillis = typeof data.startedAtMillis === "number" && Number.isFinite(data.startedAtMillis) ? data.startedAtMillis : serverNowMillis;
      const updatedAtMillis = typeof data.updatedAtMillis === "number" && Number.isFinite(data.updatedAtMillis) ? data.updatedAtMillis : startedAtMillis;
      let answeredCount = 0;
      if (typeof data.payload === "string") {
        try {
          const parsed = JSON.parse(data.payload) as { answers?: Record<string, { selectedOptionId?: unknown; textResponse?: unknown }> };
          answeredCount = Object.values(parsed.answers ?? {}).filter((entry) => entry?.selectedOptionId != null || Boolean(entry?.textResponse)).length;
        } catch {
          answeredCount = 0;
        }
      }
      result.push({
        sessionKey,
        testId,
        mode,
        parts: safeParts,
        durationMinutes,
        answeredCount,
        startedAtMillis,
        expiresAtMillis: practiceDraftExpiresAt(startedAtMillis, durationMinutes),
        updatedAtMillis,
        status: getPracticeDraftStatus(startedAtMillis, durationMinutes, serverNowMillis),
        source: "server",
      });
    }
    return { drafts: result, serverNowMillis };
  } catch {
    return { drafts: [], serverNowMillis };
  }
}

export default async function PracticePage({ searchParams }: Props) {
  const sp = await searchParams;
  const cursor = typeof sp.cursor === "string" ? sp.cursor : null;
  const [tests, user] = await Promise.all([
    findTests(
      sp.type as string | undefined,
      sp.difficulty as string | undefined,
      cursor,
      10,
    ),
    getReadIdentity(),
  ]);

  const [history, draftPayload] = user?.uid
    ? await Promise.all([
        getHistory(user.uid, 50).catch(() => ({ items: [] })),
        readServerDrafts(user.uid),
      ])
    : [{ items: [] }, { drafts: [], serverNowMillis: undefined }];
  const serverDrafts = draftPayload.drafts;
  const serverNowMillis = draftPayload.serverNowMillis;

  const testStatsByTestId: Record<number, PracticeTestUserStat> = {};
  for (const attempt of history.items) {
    const projected = attempt.scoreBreakdown.totalProjectedScore
      ?? attempt.scoreBreakdown.listening?.projectedScaledScore
      ?? attempt.scoreBreakdown.reading?.projectedScaledScore
      ?? null;
    const maxScore = attempt.scoreBreakdown.maxScore || 990;
    const existing = testStatsByTestId[attempt.testId];
    if (!existing) {
      testStatsByTestId[attempt.testId] = {
        attemptCount: 1,
        bestScore: attempt.score,
        bestProjectedScore: projected,
        maxScore,
        latestAttemptId: attempt.attemptId,
      };
    } else {
      existing.attemptCount += 1;
      if (attempt.score > existing.bestScore) {
        existing.bestScore = attempt.score;
      }
      if (projected != null && (existing.bestProjectedScore == null || projected > existing.bestProjectedScore)) {
        existing.bestProjectedScore = projected;
        existing.maxScore = maxScore;
      }
    }
  }

  return (
      <main className={`${styles.dashboard} w-full min-w-0 flex-1 space-y-6`}>
        <PracticePageHeading title="Luyện đề TOEIC" subtitle="Thi thử trọn bộ hoặc luyện từng Part, theo nhịp học của bạn." />
        <PracticeTestLauncher
          tests={tests.items}
          userUid={user?.uid ?? null}
          testStatsByTestId={testStatsByTestId}
          serverDrafts={serverDrafts}
          serverNowMillis={serverNowMillis}
        />

        {tests.items.length === 0 && (
          <section className="practice-empty-state p-8 rounded-xl bg-surface border border-line text-center text-muted">
            Chưa có đề thi phù hợp.
          </section>
        )}

        {tests.nextCursor && (
          <div className="flex justify-end">
            <Link
              href={`/practice?cursor=${encodeURIComponent(tests.nextCursor)}`}
              className="practice-next-link px-4 py-2 rounded-lg bg-surface border border-line text-sm font-semibold text-ink"
            >
              Trang tiếp
            </Link>
          </div>
        )}
      </main>
  );
}
