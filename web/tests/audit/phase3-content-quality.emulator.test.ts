import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

describe.skipIf(!hasEmulator)("P2-19 (Firestore Emulator): concurrent transactions & idempotency", () => {
  let recordContentQualityAttempt: typeof import("@/lib/services/content-quality").recordContentQualityAttempt;
  let questionQualityId: typeof import("@/lib/services/content-quality").questionQualityId;

  beforeAll(async () => {
    if (!getApps().length) {
      initializeApp({ projectId: "demo-englishgo-p219" });
    }
    const mod = await import("@/lib/services/content-quality");
    recordContentQualityAttempt = mod.recordContentQualityAttempt;
    questionQualityId = mod.questionQualityId;
  });

  beforeEach(async () => {
    const db = getFirestore();
    for (const col of ["contentQualitySummary", "contentQuestionQuality", "contentQualityReceipts"]) {
      const snap = await db.collection(col).get();
      if (!snap.empty) {
        const batch = db.batch();
        for (const doc of snap.docs) batch.delete(doc.ref);
        await batch.commit();
      }
    }
  });

  it("handles 20 concurrent attempts on the same question (8 correct, 7 wrong, 5 blanks) + idempotent replay on real Firestore Emulator", async () => {
    const outcomes: Array<"CORRECT" | "INCORRECT" | "UNANSWERED"> = [
      ...Array(8).fill("CORRECT"),
      ...Array(7).fill("INCORRECT"),
      ...Array(5).fill("UNANSWERED"),
    ];

    await Promise.all(
      outcomes.map((status, idx) =>
        recordContentQualityAttempt({
          attemptId: `emu-concurrent-${idx}`,
          testId: 901,
          submittedAtMillis: 2_000_000 + idx,
          elapsedMillis: 12_000,
          answers: [
            {
              questionId: 7001,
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

    // Replay one event to verify strict idempotency on real Firestore Emulator
    await recordContentQualityAttempt({
      attemptId: "emu-concurrent-0",
      testId: 901,
      submittedAtMillis: 2_000_000,
      elapsedMillis: 12_000,
      answers: [
        {
          questionId: 7001,
          part: 5,
          weakTag: "part-5-preposition",
          correct: true,
          unanswered: false,
          status: "CORRECT",
        },
      ],
    });

    const db = getFirestore();
    const qSnap = await db.collection("contentQuestionQuality").doc(questionQualityId(901, 7001)).get();
    const q = qSnap.data();
    expect(q?.attempts).toBe(15);
    expect(q?.correct).toBe(8);
    expect(q?.wrong).toBe(7);
    expect(q?.unanswered).toBe(5);

    const sSnap = await db.collection("contentQualitySummary").doc("current").get();
    const s = sSnap.data();
    expect(s?.attempts).toBe(20);
    expect(s?.questions).toBe(15);
    expect(s?.correct).toBe(8);
    expect(s?.wrong).toBe(7);
    expect(s?.unanswered).toBe(5);
  }, 30_000);
});
