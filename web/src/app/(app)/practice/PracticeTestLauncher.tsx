"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { useRouter } from "next/navigation";
import type { PracticeTestCard } from "@/lib/services/practice";
import useDialogFocus from "@/components/useDialogFocus";
import { formatPracticeLabel } from "@/lib/practice-label";
import { clearLocalPracticeDraft, practiceDraftKey } from "@/lib/practice-draft-storage";
import {
  formatRemainingShort,
  getPracticeDraftStatus,
  practiceDraftExpiresAt,
  remainingPracticeMillis,
  type PracticeDraftStatus,
} from "@/lib/practice-draft-status";
import { useServerClock } from "@/lib/use-server-clock";

const PARTS = [
  { part: 1, label: "Part 1", group: "LISTENING", questions: 6, minutes: 4 },
  { part: 2, label: "Part 2", group: "LISTENING", questions: 25, minutes: 15 },
  { part: 3, label: "Part 3", group: "LISTENING", questions: 39, minutes: 25 },
  { part: 4, label: "Part 4", group: "LISTENING", questions: 30, minutes: 20 },
  { part: 5, label: "Part 5", group: "READING", questions: 30, minutes: 18 },
  { part: 6, label: "Part 6", group: "READING", questions: 16, minutes: 10 },
  { part: 7, label: "Part 7", group: "READING", questions: 54, minutes: 42 },
] as const;

const ALL_PARTS = PARTS.map((item) => item.part);
const FULL_TEST_MINUTES = 120;

export interface PracticeTestUserStat {
  attemptCount: number;
  bestScore: number;
  bestProjectedScore: number | null;
  maxScore: number;
  latestAttemptId: number;
}

export interface PracticeDraftSummary {
  sessionKey: string;
  testId: number;
  mode: "exam" | "part";
  parts: number[];
  durationMinutes: number;
  answeredCount: number;
  startedAtMillis: number;
  expiresAtMillis: number;
  updatedAtMillis: number;
  status: PracticeDraftStatus;
  source: "local" | "server";
}

interface Props {
  tests: PracticeTestCard[];
  userUid: string | null;
  testStatsByTestId?: Record<number, PracticeTestUserStat>;
  serverDrafts?: PracticeDraftSummary[];
  serverNowMillis?: number;
}

type ModalTab = "exam" | "practice";
type StatusFilter = "all" | "draft" | "done" | "new";

function parsePracticeSessionKey(sessionKey: string): { testId: number; mode: "exam" | "part"; parts: number[]; durationMinutes: number } | null {
  const match = /^practice-(\d+)-(exam|part)-parts-([0-9-]+)-time-(\d+)$/.exec(sessionKey);
  if (!match) return null;
  const testId = Number(match[1]);
  const mode = match[2] as "exam" | "part";
  const parts = match[3].split("-").map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= 7);
  const durationMinutes = Number(match[4]);
  if (!Number.isInteger(testId) || parts.length === 0 || !Number.isFinite(durationMinutes) || durationMinutes < 1) return null;
  return { testId, mode, parts, durationMinutes };
}

function draftQuestionCount(parts: number[]): number {
  return parts.reduce((sum, part) => sum + (PARTS.find((item) => item.part === part)?.questions ?? 0), 0);
}

function draftScopeTitle(draft: Pick<PracticeDraftSummary, "mode" | "parts">): string {
  if (draft.mode === "exam" && draft.parts.length === ALL_PARTS.length) return "Full Test";
  return `Part ${draft.parts.join(", ")}`;
}

export default function PracticeTestLauncher({
  tests,
  userUid,
  testStatsByTestId = {},
  serverDrafts = [],
  serverNowMillis,
}: Props) {
  const router = useRouter();
  const [selectedTest, setSelectedTest] = useState<PracticeTestCard | null>(null);
  const [tab, setTab] = useState<ModalTab>("exam");
  const [selectedParts, setSelectedParts] = useState<number[]>(ALL_PARTS);
  const [durationMinutes, setDurationMinutes] = useState(FULL_TEST_MINUTES);
  const [startingLabel, setStartingLabel] = useState("");
  const [actionError, setActionError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [localDrafts, setLocalDrafts] = useState<PracticeDraftSummary[]>([]);
  const restartingRef = useRef(false);
  const lastWarmupKey = useRef("");
  const modalRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!userUid || typeof window === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalDrafts([]);
      return;
    }
    try {
      const userPrefix = practiceDraftKey(userUid, "");
      const found: PracticeDraftSummary[] = [];
      const nowMillis = serverNowMillis ?? Date.now();
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key || !key.startsWith(userPrefix)) continue;
        const sessionKey = key.slice(userPrefix.length);
        const parsedKey = parsePracticeSessionKey(sessionKey);
        if (!parsedKey) continue;
        let answeredCount = 0;
        let startedAtMillis: number | null = null;
        let updatedAtMillis = 0;
        try {
          const raw = window.localStorage.getItem(key);
          const payload = raw ? (JSON.parse(raw) as { ownerUid?: unknown; answers?: Record<string, { selectedOptionId?: unknown; textResponse?: unknown }>; startedAtMillis?: unknown; updatedAtMillis?: unknown }) : null;
          if (!payload || payload.ownerUid !== userUid) continue;
          answeredCount = Object.values(payload.answers ?? {}).filter((entry) => entry?.selectedOptionId != null || Boolean(entry?.textResponse)).length;
          startedAtMillis = typeof payload.startedAtMillis === "number" && Number.isFinite(payload.startedAtMillis) && payload.startedAtMillis > 0 ? payload.startedAtMillis : null;
          updatedAtMillis = typeof payload.updatedAtMillis === "number" && Number.isFinite(payload.updatedAtMillis) ? payload.updatedAtMillis : (startedAtMillis ?? 0);
        } catch {
          continue;
        }
        // Never grant a fresh timer to a local draft missing startedAtMillis.
        const effectiveStart = startedAtMillis ?? 0;
        const expiresAtMillis = startedAtMillis != null ? practiceDraftExpiresAt(startedAtMillis, parsedKey.durationMinutes) : 0;
        const status: PracticeDraftStatus = startedAtMillis != null ? getPracticeDraftStatus(startedAtMillis, parsedKey.durationMinutes, nowMillis) : "EXPIRED";
        found.push({
          sessionKey,
          testId: parsedKey.testId,
          mode: parsedKey.mode,
          parts: parsedKey.parts,
          durationMinutes: parsedKey.durationMinutes,
          answeredCount,
          startedAtMillis: effectiveStart,
          expiresAtMillis,
          updatedAtMillis,
          status,
          source: "local",
        });
      }
      setLocalDrafts(found);
    } catch {
      setLocalDrafts([]);
    }
  }, [serverNowMillis, tests, userUid]);

  const mergedDraftList = useMemo(() => {
    const bySessionKey = new Map<string, PracticeDraftSummary>();
    for (const server of serverDrafts) {
      bySessionKey.set(server.sessionKey, server);
    }
    for (const local of localDrafts) {
      const server = bySessionKey.get(local.sessionKey);
      if (!server) {
        bySessionKey.set(local.sessionKey, local);
      } else if (local.startedAtMillis === server.startedAtMillis && local.updatedAtMillis > server.updatedAtMillis) {
        // Same run on both local and server: keep server's expiry truth, adopt newer local answeredCount.
        bySessionKey.set(local.sessionKey, {
          ...server,
          answeredCount: Math.max(server.answeredCount, local.answeredCount),
          updatedAtMillis: local.updatedAtMillis,
        });
      } else if (local.startedAtMillis > server.startedAtMillis) {
        bySessionKey.set(local.sessionKey, local);
      }
    }
    return [...bySessionKey.values()];
  }, [localDrafts, serverDrafts]);

  const hasPotentialActiveDraft = mergedDraftList.some((draft) => draft.expiresAtMillis > 0);
  const referenceNowMillis = useServerClock(serverNowMillis, hasPotentialActiveDraft, 1000);

  const draftsByTestId = useMemo(() => {
    const grouped: Record<number, PracticeDraftSummary[]> = {};
    for (const draft of mergedDraftList) {
      const liveStatus: PracticeDraftStatus =
        draft.startedAtMillis > 0 && draft.expiresAtMillis > 0 && referenceNowMillis < draft.expiresAtMillis
          ? "ACTIVE"
          : "EXPIRED";
      const list = grouped[draft.testId] ?? [];
      list.push({ ...draft, status: liveStatus });
      grouped[draft.testId] = list;
    }
    for (const list of Object.values(grouped)) {
      list.sort((a, b) => {
        if (a.status !== b.status) return a.status === "ACTIVE" ? -1 : 1;
        return b.updatedAtMillis - a.updatedAtMillis;
      });
    }
    return grouped;
  }, [mergedDraftList, referenceNowMillis]);

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((test) => {
      const hasDraft = (draftsByTestId[test.id]?.length ?? 0) > 0;
      const hasStat = Boolean(testStatsByTestId[test.id]);
      if (statusFilter === "draft" && !hasDraft) return false;
      if (statusFilter === "done" && !hasStat) return false;
      if (statusFilter === "new" && (hasDraft || hasStat)) return false;
      if (!q) return true;
      const label = `${formatPracticeLabel(test.title)} ${formatPracticeLabel(test.type)}`.toLowerCase();
      return label.includes(q);
    });
  }, [draftsByTestId, searchQuery, statusFilter, testStatsByTestId, tests]);

  function openModal(test: PracticeTestCard, nextTab: ModalTab, resumeDraft?: PracticeDraftSummary) {
    setSelectedTest(test);
    if (resumeDraft) {
      const isFull = resumeDraft.mode === "exam" && resumeDraft.parts.length === ALL_PARTS.length;
      setTab(isFull ? "exam" : "practice");
      setSelectedParts(resumeDraft.parts);
      setDurationMinutes(resumeDraft.durationMinutes);
      return;
    }
    setTab(nextTab);
    if (nextTab === "exam") {
      setSelectedParts(ALL_PARTS);
      setDurationMinutes(FULL_TEST_MINUTES);
    } else {
      setSelectedParts([5]);
      setDurationMinutes(suggestedMinutes([5]));
    }
  }

  async function restartAndNavigate(
    testId: number,
    mode: "exam" | "part",
    parts: number[],
    durationMin: number,
    sessionKey: string,
    expectedStartedAtMillis?: number | null,
  ) {
    if (restartingRef.current || startingLabel) return;
    restartingRef.current = true;
    setActionError("");
    setStartingLabel("Đang tạo lại bài thi...");
    const requestId =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (d) =>
            (Number(d) ^ ((crypto.getRandomValues(new Uint8Array(1))[0] & 15) >> (Number(d) / 4))).toString(16),
          );
    try {
      const response = await fetch(`/api/practice/tests/${testId}/restart`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUid: userUid ?? undefined,
          mode,
          parts,
          durationMinutes: durationMin,
          expectedStartedAtMillis: expectedStartedAtMillis ?? undefined,
          requestId,
        }),
      });
      const result = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!response.ok || !result?.success) {
        setActionError(result?.error || "Không thể tạo lại bài thi lúc này. Vui lòng thử lại.");
        setStartingLabel("");
        restartingRef.current = false;
        return;
      }
      if (userUid) {
        clearLocalPracticeDraft(userUid, sessionKey, expectedStartedAtMillis ?? undefined);
      }
      router.push(sessionHref(testId, mode, parts, durationMin));
    } catch {
      setActionError("Không thể tạo lại bài thi. Vui lòng kiểm tra kết nối và thử lại.");
      setStartingLabel("");
      restartingRef.current = false;
    }
  }

  function launchDraft(test: PracticeTestCard, draft: PracticeDraftSummary, resetDraft = false) {
    if (startingLabel || restartingRef.current) return;
    if (resetDraft) {
      void restartAndNavigate(
        test.id,
        draft.mode,
        draft.parts,
        draft.durationMinutes,
        draft.sessionKey,
        draft.startedAtMillis,
      );
      return;
    }
    setStartingLabel("Đang mở bài thi...");
    router.push(sessionHref(test.id, draft.mode, draft.parts, draft.durationMinutes));
  }

  function closeModal() {
    setSelectedTest(null);
  }

  useDialogFocus(Boolean(selectedTest), closeModal, modalRef);

  function chooseFullTest() {
    setTab("exam");
    setSelectedParts(ALL_PARTS);
    setDurationMinutes(FULL_TEST_MINUTES);
  }

  function chooseAllParts() {
    setSelectedParts(ALL_PARTS);
    setDurationMinutes(FULL_TEST_MINUTES);
  }

  function togglePart(part: number) {
    setTab("practice");
    setSelectedParts((current) => {
      const next = current.includes(part)
        ? current.filter((item) => item !== part)
        : [...current, part].sort((a, b) => a - b);
      if (next.length > 0) setDurationMinutes(suggestedMinutes(next));
      return next;
    });
  }

  function resetParts() {
    setTab("practice");
    setSelectedParts([]);
    setDurationMinutes(suggestedMinutes([5]));
  }

  const totalQuestions = useMemo(
    () => selectedParts.reduce((total, part) => total + (PARTS.find((item) => item.part === part)?.questions ?? 0), 0),
    [selectedParts],
  );
  const validDuration = Number.isFinite(durationMinutes) && durationMinutes >= 1 && durationMinutes <= 180;
  const allPartsSelected = selectedParts.length === ALL_PARTS.length;
  const startDisabled = !selectedTest || selectedParts.length === 0 || !validDuration;
  const currentMode = allPartsSelected ? "exam" : "part";
  const currentSessionKey = selectedTest && !startDisabled
    ? makeSessionKey(selectedTest.id, currentMode, selectedParts, durationMinutes)
    : "";
  const selectedPartsKey = selectedParts.join(",");
  const hasLocalDraft = useMemo(() => {
    if (!selectedTest || !currentSessionKey) return false;
    const match = (draftsByTestId[selectedTest.id] ?? []).find(
      (draft) => draft.sessionKey === currentSessionKey && draft.status === "ACTIVE",
    );
    return Boolean(match);
  }, [currentSessionKey, draftsByTestId, selectedTest]);
  const warning = validDuration && totalQuestions > 0 && durationMinutes < Math.max(1, Math.round(totalQuestions / 3))
    ? `Thời gian khá ngắn cho ${totalQuestions} câu.`
    : "";

  useEffect(() => {
    if (!selectedTest || startDisabled) return;
    const warmupKey = `${selectedTest.id}:${currentMode}:${selectedPartsKey}:${durationMinutes}`;
    if (lastWarmupKey.current === warmupKey) return;
    lastWarmupKey.current = warmupKey;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/practice/tests/${selectedTest.id}/warmup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: currentMode,
          parts: selectedParts,
          durationMinutes,
        }),
        signal: controller.signal,
      }).catch(() => undefined);
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [currentMode, durationMinutes, selectedParts, selectedPartsKey, selectedTest, startDisabled]);

  function start(resetDraft = false) {
    if (!selectedTest || startDisabled || startingLabel || restartingRef.current) return;
    if (resetDraft) {
      const existing = (draftsByTestId[selectedTest.id] ?? []).find((d) => d.sessionKey === currentSessionKey);
      void restartAndNavigate(
        selectedTest.id,
        currentMode,
        selectedParts,
        durationMinutes,
        currentSessionKey,
        existing?.startedAtMillis ?? null,
      );
      return;
    }
    setStartingLabel("Đang mở bài thi...");
    router.push(sessionHref(selectedTest.id, currentMode, selectedParts, durationMinutes));
  }

  return (
    <>
      {actionError ? (
        <div role="status" className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink">
          {actionError}
        </div>
      ) : null}
      {tests.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Tìm đề thi theo tên hoặc bộ đề..."
            aria-label="Tìm đề thi"
            className="min-w-[220px] flex-1 rounded-lg border border-line bg-surface-soft px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc trạng thái đề thi">
            {([
              ["all", "Tất cả"],
              ["draft", "Đang làm dở"],
              ["done", "Đã làm"],
              ["new", "Chưa làm"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                  statusFilter === key
                    ? "bg-primary text-gold-ink"
                    : "border border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tests.length > 0 && filteredTests.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-8 text-center">
          <p className="font-bold text-ink">Không tìm thấy đề thi phù hợp trong trang này.</p>
          <p className="mt-1 text-sm text-muted">
            Bộ lọc hiện chỉ áp dụng trên danh sách đang hiển thị. Bạn có thể xóa bộ lọc hoặc chuyển sang trang tiếp.
          </p>
          <button
            type="button"
            onClick={() => { setSearchQuery(""); setStatusFilter("all"); }}
            className="mt-4 rounded-xl bg-primary px-4 py-2 text-xs font-extrabold text-gold-ink"
          >
            Xóa bộ lọc
          </button>
        </section>
      ) : (
      <div className="practice-test-grid grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredTests.map((test) => {
          const stat = testStatsByTestId[test.id];
          const testDrafts = draftsByTestId[test.id] ?? [];
          const activeDrafts = testDrafts.filter((draft) => draft.status === "ACTIVE");
          const hasDraft = testDrafts.length > 0;
          return (
            <article key={test.id} className="premium-card premium-card--interactive practice-test-card flex flex-col p-5">
              <header className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-bold text-ink">{formatPracticeLabel(test.title)}</h2>
                  {activeDrafts.length > 0 ? (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      Đang làm dở ({activeDrafts.length})
                    </span>
                  ) : hasDraft ? (
                    <span className="shrink-0 rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-extrabold text-muted">
                      Nháp đã hết hạn
                    </span>
                  ) : stat ? (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Đã làm {stat.attemptCount} lần
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted">
                  {formatPracticeLabel(test.type)} · {test.difficulty == null ? "Mọi mức độ" : `Độ khó ${test.difficulty}`}
                </p>
              </header>
              <div className="mt-3 flex gap-3 text-sm text-muted">
                <span>{test.totalQuestions} câu</span>
                <span>{test.duration} phút</span>
              </div>

              {testDrafts.length > 0 ? (
                <ul className="mt-3 space-y-2" aria-label={`Các phiên nháp của ${formatPracticeLabel(test.title)}`}>
                  {testDrafts.map((draft) => {
                    const totalForDraft = draftQuestionCount(draft.parts);
                    const remainingMs = remainingPracticeMillis(draft.startedAtMillis, draft.durationMinutes, referenceNowMillis);
                    const isExpired = draft.status === "EXPIRED";
                    return (
                      <li
                        key={draft.sessionKey}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-ink">{draftScopeTitle(draft)}</p>
                          <p className="text-muted">
                            {isExpired
                              ? `Đã hết thời gian · ${draft.answeredCount}/${totalForDraft} câu`
                              : `Đã làm ${draft.answeredCount}/${totalForDraft} câu · Còn ${formatRemainingShort(remainingMs)}`}
                          </p>
                        </div>
                        {isExpired ? (
                          <button
                            type="button"
                            onClick={() => launchDraft(test, draft, true)}
                            className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-extrabold text-ink hover:border-primary"
                          >
                            Làm lại
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => launchDraft(test, draft, false)}
                            className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-extrabold text-gold-ink"
                          >
                            Làm tiếp
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : stat ? (
                <p className="mt-3 text-sm font-semibold text-teal-ink">
                  Cao nhất:{" "}
                  {stat.bestProjectedScore != null
                    ? `~${stat.bestProjectedScore}/${stat.maxScore} TOEIC (${stat.bestScore}%)`
                    : `${stat.bestScore}%`}
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted">Chưa luyện tập</p>
              )}

              <div className="mt-auto flex gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => openModal(test, "exam")}
                  className="premium-primary flex-1 px-4 py-2 text-sm"
                >
                  Thi thử
                </button>
                <button
                  type="button"
                  onClick={() => openModal(test, "practice")}
                  className="premium-secondary flex-1 px-4 py-2 text-sm"
                >
                  Luyện tập
                </button>
                <Link
                  href={stat ? `/practice/review/${stat.latestAttemptId}` : "/practice/history"}
                  className="premium-secondary px-4 py-2 text-sm"
                >
                  {stat ? "Xem lại" : "Lịch sử"}
                </Link>
              </div>
            </article>
          );
        })}
      </div>
      )}

      {startingLabel ? <PracticeBusyOverlay title={startingLabel} description="Đang tải dữ liệu đề, audio và ảnh..." /> : null}

      {selectedTest ? (
        <div className="practice-launcher-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Đóng chọn chế độ" onClick={closeModal} />
          <section ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="practice-launcher-title" className="practice-launcher-dialog relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2 id="practice-launcher-title" className="text-xl font-extrabold text-ink">Chọn chế độ</h2>
                <p className="mt-1 text-sm text-muted">{formatPracticeLabel(selectedTest.title)}</p>
              </div>
              <button
                type="button"
                data-dialog-initial-focus
                onClick={closeModal}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-xl text-muted hover:bg-surface-soft"
                aria-label="Đóng"
              >
                ×
              </button>
            </header>

            <div className="practice-mode-switch mt-5 grid grid-cols-2 rounded-xl bg-surface-soft p-1">
              <button
                type="button"
                onClick={chooseFullTest}
                className={`rounded-lg px-4 py-2 text-sm font-extrabold ${tab === "exam" ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
              >
                Luyện thi
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("practice");
                  if (selectedParts.length === ALL_PARTS.length) {
                    setSelectedParts([5]);
                    setDurationMinutes(suggestedMinutes([5]));
                  }
                }}
                className={`rounded-lg px-4 py-2 text-sm font-extrabold ${tab === "practice" ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
              >
                Luyện tập
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <article className={`practice-choice-card rounded-xl border p-4 ${allPartsSelected && tab === "exam" ? "border-accent bg-accent/5" : "border-line bg-surface"}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={chooseFullTest} className="text-left">
                    <strong className="text-ink">Full Test (200 câu)</strong>
                    <p className="mt-1 text-sm text-muted">Làm đầy đủ đề thi như thi thật.</p>
                    <span className="mt-3 inline-flex rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">
                      120 phút · 200 câu
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={chooseFullTest}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-extrabold text-gold-ink"
                  >
                    Chọn full
                  </button>
                </div>
              </article>

              <article className="practice-choice-card rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <strong className="text-ink">Thi theo Part</strong>
                    <p className="mt-1 text-sm text-muted">Chọn một hoặc nhiều part để thi thử.</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={chooseAllParts} className="rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink">
                      Chọn tất cả
                    </button>
                    <button type="button" onClick={resetParts} className="rounded-lg border border-line px-3 py-2 text-xs font-bold text-muted">
                      Đặt lại
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  <PartGroup title="LISTENING" parts={PARTS.filter((part) => part.group === "LISTENING")} selectedParts={selectedParts} onToggle={togglePart} />
                  <PartGroup title="READING" parts={PARTS.filter((part) => part.group === "READING")} selectedParts={selectedParts} onToggle={togglePart} />
                </div>
              </article>

              <article className="practice-choice-card rounded-xl border border-line bg-surface p-4">
                <label className="text-sm font-extrabold text-ink" htmlFor="practice-duration">
                  Thời gian làm bài
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    id="practice-duration"
                    type="number"
                    min={1}
                    max={180}
                    value={durationMinutes}
                    onChange={(event) => setDurationMinutes(Number(event.target.value))}
                    className="w-32 rounded-lg border border-line bg-surface-soft px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                  />
                  <span className="text-sm text-muted">phút</span>
                  {[15, 30, 60, 120].map((minutes) => (
                    <button key={minutes} type="button" onClick={() => setDurationMinutes(minutes)} className="rounded-full border border-line px-3 py-1 text-xs font-bold text-ink">
                      {minutes} phút
                    </button>
                  ))}
                  <button type="button" onClick={() => setDurationMinutes(suggestedMinutes(selectedParts))} className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">
                    Gợi ý
                  </button>
                </div>
                <div className="mt-3 text-sm">
                  <span className="font-bold text-ink">{totalQuestions}</span>
                  <span className="text-muted"> câu · </span>
                  <span className="font-bold text-ink">{selectedParts.length ? selectedParts.map((part) => `Part ${part}`).join(", ") : "Chưa chọn part"}</span>
                </div>
                {!validDuration ? <p className="mt-2 text-sm font-bold text-red-600">Thời gian không hợp lệ.</p> : null}
                {warning ? <p className="mt-2 text-sm font-bold text-amber-600">{warning}</p> : null}
              </article>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={closeModal} className="rounded-lg border border-line px-5 py-2 text-sm font-bold text-ink">
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => start(false)}
                  disabled={startDisabled || Boolean(startingLabel)}
                  className="rounded-lg bg-accent px-5 py-2 text-sm font-extrabold text-gold-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {startingLabel ? "Đang mở..." : hasLocalDraft ? "Tiếp tục bài đang làm" : "Bắt đầu"}
                </button>
                {hasLocalDraft ? (
                  <button
                    type="button"
                    onClick={() => start(true)}
                    disabled={startDisabled || Boolean(startingLabel)}
                    className="rounded-lg bg-surface-soft px-5 py-2 text-sm font-extrabold text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {startingLabel ? "Đang mở..." : "Làm lại"}
                  </button>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

function PartGroup({
  title,
  parts,
  selectedParts,
  onToggle,
}: {
  title: string;
  parts: Array<(typeof PARTS)[number]>;
  selectedParts: number[];
  onToggle: (part: number) => void;
}) {
  return (
    <section>
      <p className="mb-2 text-xs font-extrabold text-muted">{title}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {parts.map((item) => {
          const selected = selectedParts.includes(item.part);
          return (
            <button
              key={item.part}
              type="button"
              onClick={() => onToggle(item.part)}
              className={`practice-part-option flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                selected ? "border-accent bg-accent/5 text-ink" : "border-line bg-surface text-muted"
              }`}
            >
              <span className="font-bold">{item.label}</span>
              <span>{item.questions} câu</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function suggestedMinutes(parts: number[]): number {
  if (parts.length === ALL_PARTS.length) return FULL_TEST_MINUTES;
  const total = parts.reduce((sum, part) => sum + (PARTS.find((item) => item.part === part)?.minutes ?? 0), 0);
  return Math.min(180, Math.max(1, total || 18));
}

function makeSessionKey(testId: number, mode: "exam" | "part", parts: number[], durationMinutes: number): string {
  return `practice-${testId}-${mode}-parts-${parts.join("-")}-time-${durationMinutes}`;
}

function sessionHref(testId: number, mode: "exam" | "part", parts: number[], durationMinutes: number): string {
  const params = new URLSearchParams({
    mode,
    parts: parts.join(","),
    time: String(durationMinutes),
  });
  return `/practice/session/${testId}?${params.toString()}`;
}

function PracticeBusyOverlay({ title, description }: { title: string; description: string }) {
  return (
    <div className="app-busy-overlay">
      <section className="app-busy-card">
        <span className="app-busy-spinner" />
        <div>
          <h2 className="app-busy-title">{title}</h2>
          <p className="app-busy-description">{description}</p>
        </div>
      </section>
    </div>
  );
}
