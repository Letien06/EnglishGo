"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { useRouter } from "next/navigation";
import type { PracticeTestCard } from "@/lib/services/practice";
import useDialogFocus from "@/components/useDialogFocus";
import { formatPracticeLabel } from "@/lib/practice-label";
import { practiceDraftKey } from "@/lib/practice-draft-storage";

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
  mode: "exam" | "part";
  parts: number[];
  durationMinutes: number;
  answeredCount: number;
  updatedAtMillis: number;
  source: "local" | "server";
}

interface Props {
  tests: PracticeTestCard[];
  userUid: string | null;
  testStatsByTestId?: Record<number, PracticeTestUserStat>;
  serverDraftsByTestId?: Record<number, PracticeDraftSummary>;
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

export default function PracticeTestLauncher({ tests, userUid, testStatsByTestId = {}, serverDraftsByTestId = {} }: Props) {
  const router = useRouter();
  const [selectedTest, setSelectedTest] = useState<PracticeTestCard | null>(null);
  const [tab, setTab] = useState<ModalTab>("exam");
  const [selectedParts, setSelectedParts] = useState<number[]>(ALL_PARTS);
  const [durationMinutes, setDurationMinutes] = useState(FULL_TEST_MINUTES);
  const [startingLabel, setStartingLabel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [localDraftsByTestId, setLocalDraftsByTestId] = useState<Record<number, PracticeDraftSummary>>({});
  const lastWarmupKey = useRef("");
  const modalRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!userUid || typeof window === "undefined") return;
    try {
      const userPrefix = practiceDraftKey(userUid, "");
      const found: Record<number, PracticeDraftSummary> = {};
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key || !key.startsWith(userPrefix)) continue;
        const sessionKey = key.slice(userPrefix.length);
        const parsedKey = parsePracticeSessionKey(sessionKey);
        if (!parsedKey) continue;
        let answeredCount = 0;
        let updatedAtMillis = 0;
        try {
          const raw = window.localStorage.getItem(key);
          const payload = raw ? (JSON.parse(raw) as { ownerUid?: unknown; answers?: Record<string, { selectedOptionId?: unknown; textResponse?: unknown }>; updatedAtMillis?: unknown }) : null;
          if (!payload || (payload.ownerUid != null && payload.ownerUid !== userUid)) continue;
          answeredCount = Object.values(payload.answers ?? {}).filter((entry) => entry?.selectedOptionId != null || Boolean(entry?.textResponse)).length;
          updatedAtMillis = typeof payload.updatedAtMillis === "number" && Number.isFinite(payload.updatedAtMillis) ? payload.updatedAtMillis : 0;
        } catch {
          continue;
        }
        const existing = found[parsedKey.testId];
        if (!existing || updatedAtMillis >= existing.updatedAtMillis) {
          found[parsedKey.testId] = {
            mode: parsedKey.mode,
            parts: parsedKey.parts,
            durationMinutes: parsedKey.durationMinutes,
            answeredCount,
            updatedAtMillis,
            source: "local",
          };
        }
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalDraftsByTestId(found);
    } catch {
      // Ignore storage access errors in private mode.
    }
  }, [tests, userUid]);

  const draftsByTestId = useMemo(() => {
    const merged: Record<number, PracticeDraftSummary> = { ...serverDraftsByTestId };
    for (const [idStr, local] of Object.entries(localDraftsByTestId)) {
      const id = Number(idStr);
      const server = merged[id];
      if (!server || local.updatedAtMillis >= server.updatedAtMillis) {
        merged[id] = local;
      }
    }
    return merged;
  }, [localDraftsByTestId, serverDraftsByTestId]);

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((test) => {
      const hasDraft = Boolean(draftsByTestId[test.id]);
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
    const server = serverDraftsByTestId[selectedTest.id];
    if (server && makeSessionKey(selectedTest.id, server.mode, server.parts, server.durationMinutes) === currentSessionKey) {
      return true;
    }
    if (!userUid || typeof window === "undefined") return false;
    try { return window.localStorage.getItem(practiceDraftKey(userUid, currentSessionKey)) != null; } catch { return false; }
  }, [currentSessionKey, selectedTest, serverDraftsByTestId, userUid]);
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
    if (!selectedTest || startDisabled || startingLabel) return;
    const nextHref = sessionHref(selectedTest.id, currentMode, selectedParts, durationMinutes);
    setStartingLabel(resetDraft ? "Đang tạo lại bài thi..." : "Đang mở bài thi...");
    if (resetDraft) {
      if (currentSessionKey && userUid) {
        try { window.localStorage.removeItem(practiceDraftKey(userUid, currentSessionKey)); } catch { /* Server reset still proceeds. */ }
      }
      router.push(`${nextHref}&reset=1`);
      return;
    }
    router.push(nextHref);
  }

  return (
    <>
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
          const draft = draftsByTestId[test.id];
          const hasDraft = Boolean(draft);
          const draftLabel = draft
            ? `${draft.mode === "exam" ? "Full Test" : `Part ${draft.parts.join(", ")}`} · ${draft.durationMinutes} phút${draft.answeredCount > 0 ? ` (${draft.answeredCount} câu)` : ""}`
            : "";
          return (
            <article key={test.id} className="premium-card premium-card--interactive practice-test-card p-5">
              <header className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-bold text-ink">{formatPracticeLabel(test.title)}</h2>
                  {hasDraft ? (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                      Đang làm dở
                    </span>
                  ) : stat ? (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                      Đã làm {stat.attemptCount} lần
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted">
                  {formatPracticeLabel(test.type)} · {test.difficulty == null ? "Mọi mức độ" : `Độ khó ${test.difficulty}`}
                </p>
              </header>
              <div className="mt-4 flex gap-3 text-sm text-muted">
                <span>{test.totalQuestions} câu</span>
                <span>{test.duration} phút</span>
              </div>
              {hasDraft ? (
                <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-300">
                  Nháp: {draftLabel}
                </p>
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
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => openModal(test, draft && draft.mode === "part" ? "practice" : "exam", draft)}
                  className="premium-primary flex-1 px-4 py-2 text-sm"
                >
                  {hasDraft ? "Làm tiếp" : "Thi thử"}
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
