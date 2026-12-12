"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { decodeHTML } from "entities";
import { parseVocabularyEntries, vocabularyRowsText } from "@/lib/practice-vocabulary";
import Link from "@/components/IntentLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PracticePrefetch from "@/components/PracticePrefetch";
import { useStudyPerformance } from "@/lib/use-study-performance";
import StudySaveStatus from "@/components/StudySaveStatus";
import PracticeSaveGuard from "@/components/PracticeSaveGuard";
import PracticeHeader from "../../_components/PracticeHeader";
import SelectionDictionary from "@/components/SelectionDictionary";
import WorkspaceAnnotator, { WorkspaceAnnotationAnchor } from "@/components/WorkspaceAnnotator";
import { usePracticeResume } from "@/lib/use-practice-resume";
import { useActiveStudyTimer } from "@/lib/use-active-study-timer";
import { formatPracticePartParam } from "@/lib/practice-part-param";
import { practiceNavigationTarget, practiceWindowInfo, type PracticeWindowSession } from "@/lib/practice-window";
import { setActiveLearnerId } from "@/lib/client-learning-progress-cache";
import { useListeningProgressQueue } from "@/lib/reading-progress-queue";
import { markLearningReady } from "@/components/PerformanceTelemetry";
import { markVisited, routeKey } from "@/lib/nav/session-nav";
import type {
  DauToeicPracticeItem,
  DauToeicQuestion,
} from "@/types/dautoeic";

interface Props {
  session: PracticeWindowSession;
  partId: string;
  partNum: number;
  level: number;
  mode: string;
  assist: number;
  userLoggedIn: boolean;
  initialIndex: number;
  initialAuto?: boolean;
  reviewRun?: string;
  userUid: string | null;
}

type PracticeMode = "normal" | "bilingual" | "fill" | "flip";
type Token = { type: "word" | "space" | "punct"; value: string };
type MyVocabSet = { id: number; title: string };

const modes: Array<[PracticeMode, string, string]> = [
  ["normal", "▦", "Bình thường"],
  ["bilingual", "文", "Song ngữ"],
  ["fill", "✍", "Điền từ"],
  ["flip", "⇄", "Lật từ"],
];


export default function ListenPracticeClient({
  session,
  partId,
  partNum,
  level,
  mode,
  assist,
  userUid,
  userLoggedIn,
  initialIndex,
  initialAuto = false,
  reviewRun,
}: Props) {
  const initialMode = normalizeMode(mode);
  const router = useRouter();
  const { offset, total } = practiceWindowInfo(session);
  const [activeMode, setActiveMode] = useState<PracticeMode>(initialMode);
  const [activeAssist, setActiveAssist] = useState(assist);
  const items = session.items;
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [answeredMap, setAnsweredMap] = useState<Record<string, string>>({});
  const progressQueue = useListeningProgressQueue(userUid, userLoggedIn);
  const enqueueProgress = progressQueue.enqueue;
  const pendingAnswers = useMemo(() => {
    const answers: Record<string, string> = {};
    if (reviewRun) return answers;
    for (const action of progressQueue.pending) {
      if (action.part === partNum && action.level === level && action.testId === session.testId) answers[action.questionId] = action.selectedAnswer;
    }
    return answers;
  }, [level, partNum, progressQueue.pending, session.testId, reviewRun]);
  const [revealedMap, setRevealedMap] = useState<Record<string, number[]>>({});
  const [fillValues, setFillValues] = useState<Record<string, string>>({});
  const { markInteraction, resumeStatus } = usePracticeResume({ skill: "listening", uid: userUid, part: partNum, level, testId: session.testId, items, setAnswers: setAnsweredMap, setIndex: setCurrentIndex, pendingAnswers, currentAnswers: answeredMap, currentIndex, reviewRun });
  const [showNote, setShowNote] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [dismissedCompletion, setDismissedCompletion] = useState(false);
  const [auto, setAuto] = useState(initialAuto);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [favorite, setFavorite] = useState(false);
  const [toolStatus, setToolStatus] = useState("");
  const [loadedImageUrl, setLoadedImageUrl] = useState<string | null>(null);
  const [audioErrorUrl, setAudioErrorUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const replayCountRef = useRef(0);
  const autoAdvanceRef = useRef<number | null>(null);
  const item = items[currentIndex] ?? items[0];
  const { elapsed, consumeItemSeconds } = useActiveStudyTimer(item.id);
  const sessionQuestions = useMemo(() => items.flatMap((entry) => entry.questions), [items]);
  const allVisibleQuestionsAnswered = sessionQuestions.length > 0 && sessionQuestions.every((question) => Boolean(answeredMap[question.id]));
  const fixedMistakeCount = useMemo(
    () => sessionQuestions.filter((question) => answeredMap[question.id] === normalizeAnswer(question.correctAnswer)).length,
    [answeredMap, sessionQuestions],
  );
  const reachedEnd = offset + currentIndex >= total - 1;
  const isMistakeReview = Boolean(reviewRun && reviewRun !== "all");
  const hasPendingSync = progressQueue.pending.length > 0 || progressQueue.isSaving;
  const syncBlocked = hasPendingSync || Boolean(progressQueue.error);
  const showCompletion = !reviewRun && reachedEnd && allVisibleQuestionsAnswered && !dismissedCompletion;
  const showMistakeCompletion = isMistakeReview && reachedEnd && allVisibleQuestionsAnswered && !dismissedCompletion;
  const reviewHref = `/review/practice?skill=listening&part=${partNum}&level=${level}${session.testId ? `&testId=${encodeURIComponent(session.testId)}` : ""}&run=listen-complete`;
  const startTransitionTiming = useStudyPerformance("listening", item.id);


  useEffect(() => {
    setActiveLearnerId(userUid);
  }, [userUid]);

  useEffect(() => {
    if (!Object.keys(pendingAnswers).length) return;
    // Restore durable answers even when the history request is offline.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnsweredMap((previous) => ({ ...pendingAnswers, ...previous }));
  }, [pendingAnswers]);

  useEffect(() => {
    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent("englishgo:overdelay-ready", {
          detail: { key: "practice-ready" },
        }));
      });
    });
    return () => {
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  const updatePracticeUrl = useCallback((next: { mode?: PracticeMode; assist?: number; q?: number }) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const isReviewRoute = url.pathname.startsWith("/review/practice");
    url.searchParams.set("part", formatPracticePartParam(partNum, url.pathname));
    if (isReviewRoute) {
      url.searchParams.set("skill", "listening");
      if (reviewRun) url.searchParams.set("run", reviewRun);
    }
    if (session.testId) {
      url.searchParams.set("testId", session.testId);
      if (!isReviewRoute) url.searchParams.delete("level");
    } else if (!isReviewRoute || !url.searchParams.has("testId")) {
      url.searchParams.set("level", String(level));
      if (!isReviewRoute) url.searchParams.delete("testId");
    }
    url.searchParams.set("mode", next.mode ?? activeMode);
    url.searchParams.set("assist", String(next.assist ?? activeAssist));
    url.searchParams.set("q", String(offset + (next.q ?? currentIndex)));
    if (session.windowOffset !== undefined) {
      if (auto) url.searchParams.set("auto", "1");
      else url.searchParams.delete("auto");
    }
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  }, [activeAssist, activeMode, auto, currentIndex, level, offset, partNum, reviewRun, session.testId, session.windowOffset]);

  const switchMode = useCallback((nextMode: PracticeMode) => {
    if (nextMode === activeMode) return;
    setActiveMode(nextMode);
    updatePracticeUrl({ mode: nextMode });
  }, [activeMode, updatePracticeUrl]);

  const switchAssist = useCallback((nextAssist: number) => {
    if (nextAssist === activeAssist) return;
    setActiveAssist(nextAssist);
    updatePracticeUrl({ assist: nextAssist });
  }, [activeAssist, updatePracticeUrl]);


  // Mark this practice route as visited so re-opening it later this session
  // (e.g. tapping "Luyện ngay" again) does not flash the loading overlay.
  useEffect(() => {
    markVisited(
      routeKey("/listen/practice", {
        part: partId,
        level: session.testId ? undefined : String(level),
        testId: session.testId,
        mode: activeMode,
        assist: String(activeAssist),
      }),
    );
  }, [activeAssist, activeMode, partId, level, session.testId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    updatePracticeUrl({ q: currentIndex });
  }, [currentIndex, updatePracticeUrl]);

  const goTo = useCallback((index: number, options: { play?: boolean } = {}) => {
    const target = practiceNavigationTarget(session, index);
    if (!target) return;
    startTransitionTiming(target.reload);
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
    audioRef.current?.pause();
    if (target.reload) {
      const url = new URL(window.location.href);
      const isReviewRoute = url.pathname.startsWith("/review/practice");
      url.searchParams.set("part", formatPracticePartParam(partNum, url.pathname));
      if (isReviewRoute) {
        url.searchParams.set("skill", "listening");
        if (reviewRun) url.searchParams.set("run", reviewRun);
      }
      if (session.testId) {
        url.searchParams.set("testId", session.testId);
        if (!isReviewRoute) url.searchParams.delete("level");
      } else if (!isReviewRoute || !url.searchParams.has("testId")) {
        url.searchParams.set("level", String(level));
      }
      url.searchParams.set("mode", activeMode);
      url.searchParams.set("assist", String(activeAssist));
      url.searchParams.set("q", String(target.absoluteIndex));
      if (auto) url.searchParams.set("auto", "1");
      else url.searchParams.delete("auto");
      router.push(`${url.pathname}${url.search}`);
      return;
    }
    setCurrentIndex(index);
    setShowNote(false);
    setFavorite(false);
    setAudioErrorUrl(null);
    replayCountRef.current = 0;
    if (typeof window !== "undefined" && window.scrollY > 24) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
    if (options.play) {
      window.setTimeout(() => audioRef.current?.play().catch(() => undefined), 100);
    }
  }, [activeAssist, activeMode, auto, level, partNum, reviewRun, router, session, startTransitionTiming]);

  const handleAnswer = useCallback((question: DauToeicQuestion, selected: string) => {
    if (answeredMap[question.id]) return;
    const correctAnswer = normalizeAnswer(question.correctAnswer);
    const selectedAnswer = normalizeAnswer(selected);
    const correct = selectedAnswer === correctAnswer;
    setAnsweredMap((prev) => ({ ...prev, [question.id]: selectedAnswer }));

    if (correct && auto && offset + currentIndex < total - 1 && item.questions.every((entry) => entry.id === question.id || answeredMap[entry.id] === normalizeAnswer(entry.correctAnswer))) {
      if (autoAdvanceRef.current !== null) window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = window.setTimeout(() => {
        autoAdvanceRef.current = null;
        goTo(currentIndex + 1, { play: true });
      }, 900);
    }

    if (reviewRun !== "all") enqueueProgress({
      part: partNum,
      level,
      testId: session.testId,
      itemId: item.id,
      questionId: question.id,
      selectedAnswer,
      correctAnswer,
      modeUsed: activeMode,
      replayCount: replayCountRef.current,
      assistPercent: activeAssist,
      elapsedSeconds: consumeItemSeconds(),
    });
  }, [activeAssist, activeMode, answeredMap, auto, consumeItemSeconds, currentIndex, enqueueProgress, goTo, item.id, item.questions, level, offset, partNum, reviewRun, total, session.testId]);

  useEffect(() => {
    const modifierCandidates = new Set<string>();
    const clearCandidates = () => modifierCandidates.clear();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) { clearCandidates(); return; }
      if (event.key === "Control" || event.key === "Shift") {
        if (event.altKey || event.metaKey || (event.key === "Control" && event.shiftKey) || (event.key === "Shift" && event.ctrlKey)) {
          clearCandidates();
        } else if (!event.repeat) {
          modifierCandidates.add(event.key);
        }
        return;
      }
      clearCandidates();
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      if (event.key === "Tab" && (activeMode === "fill" || activeMode === "flip")) {
        const firstQuestion = item.questions[0];
        if (!firstQuestion) return;
        event.preventDefault();
        revealNextWords(firstQuestion, partNum, activeMode, activeAssist, revealedMap, setRevealedMap, 1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(currentIndex - 1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(currentIndex + 1);
        return;
      }
      if (event.key === " " && audioRef.current) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag !== "BUTTON" && tag !== "A" && tag !== "SELECT") {
          event.preventDefault();
          if (audioRef.current.paused) audioRef.current.play().catch(() => undefined);
          else audioRef.current.pause();
          return;
        }
      }
      if ((event.key === "r" || event.key === "R") && audioRef.current) {
        event.preventDefault();
        rewindAudio(audioRef.current, 3);
        replayCountRef.current += 1;
        return;
      }
      const keyMap: Record<string, string> = { "1": "A", "2": "B", "3": "C", "4": "D", a: "A", b: "B", c: "C", d: "D", A: "A", B: "B", C: "C", D: "D" };
      const answer = keyMap[event.key];
      if (!answer || (partNum === 2 && answer === "D")) return;
      const unanswered = item.questions.find((question) => !answeredMap[question.id]);
      if (unanswered) handleAnswer(unanswered, answer);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      const standalone = modifierCandidates.delete(event.key);
      if (!standalone || isTypingTarget(event.target) || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || !audioRef.current) return;
      if (event.key === "Control") {
        if (audioRef.current.paused) {
          audioRef.current.play().catch(() => undefined);
        } else {
          audioRef.current.pause();
        }
        return;
      }
      if (event.key === "Shift") {
        rewindAudio(audioRef.current, 3);
        replayCountRef.current += 1;
        return;
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", clearCandidates);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", clearCandidates);
    };
  }, [activeAssist, activeMode, answeredMap, currentIndex, goTo, handleAnswer, item, partNum, revealedMap]);

  useEffect(() => () => {
    if (autoAdvanceRef.current !== null) window.clearTimeout(autoAdvanceRef.current);
  }, []);

  const currentQuestion = item.questions[0];
  const vocabularyPool = useMemo(
    () => items.flatMap((entry) => [entry.vocabulary, ...entry.questions.map((question) => question.vocabulary)]),
    [items],
  );
  useEffect(() => { markLearningReady("first-question"); }, [item.id]);

  return (
    <main className="skill-workspace skill-workspace--listen design-system min-h-dvh bg-surface" onPointerDownCapture={markInteraction} onKeyDownCapture={markInteraction}>
      <PracticeHeader skill="listening" partId={partId} part={partNum} level={level} testId={session.testId} testName={session.testName} setName={session.setName} grouped={session.grouping === "balanced"} modes={modes} activeMode={activeMode} onModeChange={switchMode} auto={auto} onToggleAuto={() => setAuto((value) => !value)} elapsed={formatElapsed(elapsed)} assist={activeAssist} onAssistChange={switchAssist} />
      <PracticePrefetch session={session} index={currentIndex} />
      <StudySaveStatus {...progressQueue} pendingLabel="câu" message={resumeStatus} />
      <PracticeSaveGuard queue={progressQueue} backHref={reviewRun ? "/vocab/review" : `/listen?part=${partId}`} />

      <SelectionDictionary
        compact
        learnerId={userUid ?? "guest"}
        vocabulary={item.vocabulary ?? currentQuestion?.vocabulary ?? null}
        vocabularyPool={vocabularyPool}
        context={{
          id: item.id,
          title: `Luyện nghe · Part ${partNum}`,
          sentence: cleanDisplayText(currentQuestion?.questionText ?? item.transcript ?? ""),
        }}
      >
      <WorkspaceAnnotator uid={userUid} context={{ surface: "listen", resourceId: `${session.testId ?? `${partId}:level:${level}`}:${item.id}`, questionKey: "workspace" }} legacyContexts={item.questions.map((question) => ({ surface: "listen", resourceId: `${session.testId ?? `${partId}:level:${level}`}:${item.id}`, questionKey: question.id }))} className="practice-content grid min-h-[calc(100dvh-8rem)] lg:grid-cols-[1fr_1fr]">
        <section data-annotation-anchor="source" className="practice-source-pane border-b border-line px-4 py-5 sm:px-6 lg:border-b-0 lg:border-r lg:px-10 lg:py-8">
          <WorkspaceAnnotationAnchor target="instruction"><p className="mb-5 text-lg italic text-ink sm:text-xl lg:mb-8">
            {partNum === 1
              ? "Select the one statement that best describes what you see in the picture."
              : "Select the best response to each question."}
          </p></WorkspaceAnnotationAnchor>

          <div data-annotation-anchor="source:audio" data-annotation-controls className="practice-audio-card rounded-2xl border border-line bg-surface p-4">
            {(() => {
              const currentAudioUrl = item.audioUrl ?? currentQuestion?.audioUrl ?? null;
              return currentAudioUrl ? (
                <>
                  <audio
                    ref={audioRef}
                    src={currentAudioUrl}
                    controls
                    preload="metadata"
                    className="w-full"
                    onLoadedMetadata={() => {
                      setAudioErrorUrl(null);
                      markLearningReady("audio");
                    }}
                    onError={() => setAudioErrorUrl(currentAudioUrl)}
                    onPlay={() => {
                      setAudioErrorUrl(null);
                      replayCountRef.current += 1;
                    }}
                    onRateChange={(event) => {
                      setPlaybackRate(event.currentTarget.playbackRate);
                    }}
                  />
                  {audioErrorUrl === currentAudioUrl && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-ink" role="alert">
                      <span>Không tải được âm thanh. Kiểm tra mạng và thử lại.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAudioErrorUrl(null);
                          audioRef.current?.load();
                          audioRef.current?.play().catch(() => undefined);
                        }}
                        className="shrink-0 rounded-lg border border-danger-line bg-surface px-2.5 py-1 font-bold text-ink"
                      >
                        Thử tải lại
                      </button>
                    </div>
                  )}
                </>
              ) : null;
            })()}
            <div className="practice-audio-actions mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!audioRef.current) return;
                  rewindAudio(audioRef.current, 3);
                  replayCountRef.current += 1;
                }}
                className="rounded-xl border border-warning-line px-4 py-2 text-sm font-extrabold text-primary-ink"
              >
                ↺ 3s
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!audioRef.current) return;
                  rewindAudio(audioRef.current, 5);
                  replayCountRef.current += 1;
                }}
                className="rounded-xl border border-warning-line px-4 py-2 text-sm font-extrabold text-primary-ink"
              >
                ↺ 5s
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextRate = nextPlaybackRate(audioRef.current?.playbackRate ?? playbackRate);
                  if (audioRef.current) audioRef.current.playbackRate = nextRate;
                  setPlaybackRate(nextRate);
                }}
                className="rounded-xl border border-warning-line px-4 py-2 text-sm font-extrabold text-primary-ink"
              >
                {playbackRate}x
              </button>
            </div>
          </div>

          {(() => {
            const imageUrl = item.imageUrl ?? currentQuestion?.imageUrl;
            const imageLoaded = Boolean(imageUrl && loadedImageUrl === imageUrl);
            return imageUrl ? (
              <WorkspaceAnnotationAnchor target="source:image">
                <div className="relative mt-4 flex min-h-[240px] w-full items-center justify-center overflow-hidden rounded-[14px] bg-surface-soft/50 sm:min-h-[320px]">
                  {!imageLoaded && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 animate-pulse rounded-[14px] bg-surface-soft/80"
                    />
                  )}
                  <Image
                    key={imageUrl}
                    ref={(el) => {
                      if (el?.complete && el.naturalWidth > 0 && loadedImageUrl !== imageUrl) {
                        setLoadedImageUrl(imageUrl);
                      }
                    }}
                    src={imageUrl}
                    alt="Listening question"
                    width={1200}
                    height={800}
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    onLoad={() => setLoadedImageUrl(imageUrl)}
                    onError={() => setLoadedImageUrl(imageUrl)}
                    className={`practice-source-image max-h-[62dvh] w-full object-contain transition-opacity duration-200 ${imageLoaded ? "opacity-100" : "opacity-0"}`}
                  />
                </div>
              </WorkspaceAnnotationAnchor>
            ) : null;
          })()}
        </section>

        <section className="practice-question-pane px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
          <div className="mb-4 flex items-center justify-between">
            <span className="practice-question-count rounded-full border border-info-line bg-info-soft px-4 py-1 text-sm font-extrabold text-info-ink">
              #{offset + currentIndex + 1}/{total}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!currentQuestion) return;
                setFavorite((value) => !value);
                await postTool("/api/listening/favorites", {
                  part: partNum,
                  level,
                  itemId: item.id,
                  questionId: currentQuestion.id,
                });
              }}
              className={`rounded-xl border px-4 py-3 ${favorite ? "border-warning-line bg-warning-soft text-primary-ink" : "border-line text-primary-ink"}`}
              aria-label="Yêu thích"
            >
              {favorite ? "★" : "☆"}
            </button>
          </div>
          <h2 className="mb-5 text-3xl font-extrabold text-ink">
            {partNum === 3 || partNum === 4 ? "Nhóm câu hỏi" : "Question"}
          </h2>

          <div className="practice-question-card rounded-2xl border border-line bg-surface p-5">
            {item.questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                item={item}
                question={question}
                index={index}
                partNum={partNum}
                mode={activeMode}
                assist={activeAssist}
                answered={answeredMap[question.id] ?? null}
                revealedMap={revealedMap}
                fillValues={fillValues}
                onReveal={(optionKey, tokenIndexes) => {
                  const key = maskKey(question.id, optionKey);
                  setRevealedMap((prev) => ({
                    ...prev,
                    [key]: mergeIndexes(prev[key], tokenIndexes),
                  }));
                }}
                onFillValue={(key, value) => {
                  setFillValues((prev) => ({ ...prev, [key]: value }));
                }}
                onHint={(count) => revealNextWords(question, partNum, activeMode, activeAssist, revealedMap, setRevealedMap, count)}
                onRevealAll={() => revealAllWords(question, partNum, activeAssist, setRevealedMap)}
                onAnswer={(selected) => handleAnswer(question, selected)}
              />
            ))}
          </div>

          {showNote && currentQuestion && (
            <ToolBox
              title="Ghi chú"
              textareaName="note"
              placeholder="Viết ghi chú của bạn..."
              status={toolStatus}
              onSubmit={async (form) => {
                const payload = await postTool("/api/listening/notes", {
                  itemId: item.id,
                  questionId: currentQuestion.id,
                  note: String(form.get("note") ?? ""),
                });
                setToolStatus(payload?.data?.message ?? "Đã xử lý.");
              }}
            />
          )}
        </section>
      </WorkspaceAnnotator>
      </SelectionDictionary>

      {showCompletion && <section className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-xl rounded-2xl border border-success-line bg-success-soft p-5 text-center shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="listen-complete-title">
        <h2 id="listen-complete-title" className="text-xl font-extrabold text-success-ink">Bạn đã hoàn thành bài {labelForCompletion(partNum)}</h2>
        <p className="mt-2 text-sm text-success-ink">
          {syncBlocked
            ? "Bạn đã trả lời hết bài, nhưng có câu đang chờ đồng bộ lên máy chủ. Hãy giữ kết nối hoặc thử lưu lại để xác nhận kết quả."
            : "Tiến độ đã được ghi nhận. Hãy ôn lại câu sai để nhớ lâu hơn."}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {syncBlocked ? (
            <button type="button" onClick={() => void progressQueue.retry()} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-gold-ink">Thử đồng bộ lại</button>
          ) : (
            <Link href={reviewHref} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-gold-ink no-underline">Ôn câu sai</Link>
          )}
          <button type="button" onClick={() => setDismissedCompletion(true)} className="rounded-xl border border-success-line bg-surface px-4 py-2.5 text-sm font-extrabold text-success-ink">Xem giải thích</button>
          <button type="button" onClick={() => { const url = new URL(window.location.href); url.searchParams.set("q", "0"); url.searchParams.delete("review"); router.push(`${url.pathname}${url.search}`); }} className="rounded-xl border border-success-line bg-surface px-4 py-2.5 text-sm font-extrabold text-success-ink">Ôn lại từ đầu</button>
          <Link href={`/listen?part=${partId}`} className="rounded-xl border border-success-line bg-surface px-4 py-2.5 text-sm font-extrabold text-success-ink no-underline">Về danh sách</Link>
        </div>
      </section>}

      {showMistakeCompletion && <section className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-xl rounded-2xl border border-success-line bg-success-soft p-5 text-center shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="listen-mistake-complete-title">
        <h2 id="listen-mistake-complete-title" className="text-xl font-extrabold text-success-ink">Hoàn thành phiên ôn câu sai</h2>
        <p className="mt-2 text-sm text-success-ink">
          {syncBlocked
            ? <>Bạn đã trả lời đúng <strong>{fixedMistakeCount}/{sessionQuestions.length}</strong> câu trên màn hình. Kết quả đang chờ đồng bộ lên máy chủ trước khi cập nhật danh sách câu sai.</>
            : <>Bạn đã khắc phục được <strong>{fixedMistakeCount}/{sessionQuestions.length}</strong> câu. Các câu làm đúng đã được gỡ khỏi danh sách sai.</>}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {syncBlocked ? (
            <button type="button" onClick={() => void progressQueue.retry()} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-gold-ink">Thử đồng bộ lại</button>
          ) : (
            <Link href="/vocab/review" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-gold-ink no-underline">Quay lại Ôn hôm nay</Link>
          )}
          <button type="button" onClick={() => setDismissedCompletion(true)} className="rounded-xl border border-success-line bg-surface px-4 py-2.5 text-sm font-extrabold text-success-ink">Xem giải thích</button>
          <Link href={`/listen?part=${partId}`} className="rounded-xl border border-success-line bg-surface px-4 py-2.5 text-sm font-extrabold text-success-ink no-underline">Về danh sách bài nghe</Link>
        </div>
      </section>}

      {showShortcuts && (
        <aside className="fixed bottom-20 left-4 z-50 w-72 rounded-2xl border border-line bg-surface p-4 text-xs text-ink shadow-2xl" aria-label="Bảng phím tắt luyện nghe">
          <div className="mb-2 flex items-center justify-between font-extrabold">
            <span>Phím tắt luyện nghe</span>
            <button type="button" onClick={() => setShowShortcuts(false)} aria-label="Đóng bảng phím tắt" className="rounded px-1.5 py-0.5 text-ink3 hover:text-ink">✕</button>
          </div>
          <ul className="space-y-1.5 text-ink2">
            <li className="flex justify-between"><span>Phát / Tạm dừng</span><kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px]">Space</kbd></li>
            <li className="flex justify-between"><span>Tua lại 3 giây</span><kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px]">R / Shift</kbd></li>
            <li className="flex justify-between"><span>Chọn đáp án</span><kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px]">1–4 / A–D</kbd></li>
            <li className="flex justify-between"><span>Câu trước / sau</span><kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px]">← / →</kbd></li>
          </ul>
        </aside>
      )}

      <footer className="skill-workspace-footer sticky bottom-0 z-40 flex h-16 items-center justify-between gap-2 px-3 sm:px-7">
        <div className="flex gap-2 sm:gap-3">
          <button onClick={() => setShowNote((value) => !value)} className="rounded-xl bg-surface px-3 py-2 text-sm font-extrabold text-primary-ink sm:px-5" aria-label="Ghi chú">
            ✎<span className="hidden sm:inline"> Ghi chú</span>
          </button>
          <button type="button" onClick={() => setShowShortcuts((value) => !value)} className="hidden rounded-xl bg-surface px-3 py-2 text-sm font-extrabold text-ink3 sm:inline-flex" aria-label="Phím tắt" aria-expanded={showShortcuts}>
            ⌨ Phím tắt
          </button>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button aria-label="Bài trước" onClick={() => goTo(currentIndex - 1)} disabled={offset + currentIndex === 0} className="rounded-xl px-4 py-3 font-extrabold disabled:opacity-40 sm:px-5">‹</button>
          <span className="px-3 py-3 text-sm font-bold tabular-nums sm:px-5">{offset + currentIndex + 1}/{total}</span>
          <button aria-label="Bài tiếp" onClick={() => goTo(currentIndex + 1)} disabled={offset + currentIndex >= total - 1} className="rounded-xl px-4 py-3 font-extrabold disabled:opacity-40 sm:px-5">›</button>
        </div>
      </footer>
    </main>
  );
}

function labelForCompletion(part: number) { return `Part ${part}`; }

function QuestionCard({
  item,
  question,
  index,
  partNum,
  mode,
  assist,
  answered,
  revealedMap,
  fillValues,
  onReveal,
  onFillValue,
  onHint,
  onRevealAll,
  onAnswer,
}: {
  item: DauToeicPracticeItem;
  question: DauToeicQuestion;
  index: number;
  partNum: number;
  mode: PracticeMode;
  assist: number;
  answered: string | null;
  revealedMap: Record<string, number[]>;
  fillValues: Record<string, string>;
  onReveal: (optionKey: string, tokenIndexes: number[]) => void;
  onFillValue: (key: string, value: string) => void;
  onHint: (count: number) => void;
  onRevealAll: () => void;
  onAnswer: (selected: string) => void;
}) {
  const translations = useMemo(
    () => parseOptionTranslations(cleanDisplayText(firstText(question.answerTranslationVi, question.translationVi, item.translation))),
    [item.translation, question.answerTranslationVi, question.translationVi],
  );
  const options = questionOptions(question, partNum);
  const correctAnswer = normalizeAnswer(question.correctAnswer);
  const correct = answered != null && answered === correctAnswer;
  const showQuestionText = partNum >= 3;
  const showOptionText = shouldShowOptionText(partNum, mode);
  const hasMaskableOptionText = options.some((option) => hasMeaningfulOptionText(option.text, option.key));

  return (
    <div data-annotation-anchor={`question:${question.id}`}>
      <article className="mb-8 last:mb-0">
      {showQuestionText ? (
          <WorkspaceAnnotationAnchor target={`question:${question.id}:prompt`}>
            <h3 className="mb-5 text-xl font-extrabold text-ink">{normalizeQuestionText(partNum, question.questionText, index + 1)}</h3>
          </WorkspaceAnnotationAnchor>
      ) : null}

      {(mode === "fill" || mode === "flip") && hasMaskableOptionText && (
        <div className="practice-hintbar mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-line bg-teal-soft px-4 py-3">
          <strong className="text-sm text-teal-ink">
            Nghe & {mode === "fill" ? "Điền từ" : "Lật từ"} - {assist}%
          </strong>
          <div className="flex flex-wrap gap-2 text-sm font-bold text-teal-ink">
            <button type="button" onClick={() => onHint(1)}>
              {mode === "fill" ? "Gợi ý" : "Lật từ tiếp"}
            </button>
            {mode === "flip" && (
              <button type="button" onClick={() => onHint(3)}>
                Lật 3 từ
              </button>
            )}
            <button type="button" onClick={onRevealAll}>
              Mở tất cả
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {options.map((option) => <WorkspaceAnnotationAnchor key={option.key} target={`question:${question.id}:option:${option.key}`}>
          <AnswerOption
            questionId={question.id}
            optionKey={option.key}
            text={option.text}
            translation={translations[option.key]}
            showOptionText={showOptionText}
            correctAnswer={correctAnswer}
            selected={answered}
            mode={mode}
            assist={assist}
            revealedIndexes={revealedMap[maskKey(question.id, option.key)] ?? []}
            fillValues={fillValues}
            onReveal={(tokenIndexes) => onReveal(option.key, tokenIndexes)}
            onFillValue={onFillValue}
            onAnswer={() => onAnswer(option.key)}
          />
        </WorkspaceAnnotationAnchor>)}
      </div>

      {answered && (
        <small className={`mt-4 block text-sm font-extrabold ${correct ? "text-success-ink" : "text-danger-ink"}`} aria-live="polite">
          {correct ? "Đúng" : `Chưa đúng. Đáp án đúng: ${correctAnswer}`}
        </small>
      )}

      {answered && (
        <section className="mt-5 space-y-4 text-sm text-ink">
          <ResultCard
            correct={correct}
            value={correct ? `Bạn chọn ${answered}. Đáp án đúng.` : `Bạn chọn ${answered}. Đáp án đúng là ${correctAnswer}.`}
          />
          {firstText(question.explanationVi, question.explanationEn) && (
            <SolutionBlock
              title="Giải thích"
              value={firstText(question.explanationVi, question.explanationEn)}
              tone="blue"
            />
          )}
          {firstText(question.answerTranslationVi, question.translationVi, item.translation) && (
            <SolutionBlock
              title="Dịch nghĩa câu hỏi"
              value={firstText(question.answerTranslationVi, question.translationVi, item.translation)}
              tone="sky"
            />
          )}
          {firstText(question.vocabulary, item.vocabulary) && (
            <VocabularyStudyBlock
              item={item}
              question={question}
              value={firstText(question.vocabulary, item.vocabulary)}
            />
          )}
        </section>
      )}
      </article>
    </div>
  );
}

function ResultCard({ correct, value }: { correct: boolean; value: string }) {
  return (
    <section
      className={`rounded-2xl border p-4 ${
        correct ? "border-success-line bg-success-soft text-success-ink" : "border-danger-line bg-danger-soft text-danger-ink"
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-base font-extrabold">
          {correct ? "✓" : "!"}
        </span>
        <div>
          <strong className="block text-base">Kết quả</strong>
          <p className="mt-1 font-bold">{value}</p>
        </div>
      </div>
    </section>
  );
}

function SolutionBlock({ title, value, tone }: { title: string; value: string; tone: "blue" | "sky" }) {
  const toneClass = tone === "sky"
    ? "border-teal-line bg-teal-soft text-teal-ink"
    : "border-info-line bg-info-soft text-info-ink";
  const iconClass = tone === "sky" ? "bg-teal-soft text-teal-ink" : "bg-info-soft text-info-ink";

  return (
    <section className={`rounded-2xl border p-4 ${toneClass}`}>
      <div className="mb-3 flex items-center gap-3">
        <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold ${iconClass}`}>
          文
        </span>
        <strong className="text-base">{title}</strong>
      </div>
      <p className="whitespace-pre-wrap leading-relaxed">{value}</p>
    </section>
  );
}

function VocabularyStudyBlock({
  value,
}: {
  item: DauToeicPracticeItem;
  question: DauToeicQuestion;
  value: string;
}) {
  const entries = useMemo(() => parseVocabularyEntries(value), [value]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [status, setStatus] = useState("");
  const [sets, setSets] = useState<MyVocabSet[]>([]);
  const [setId, setSetId] = useState<string>("");
  const [loadingSets, setLoadingSets] = useState(true);

  useEffect(() => {
    if (entries.length === 0) return;
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/vocab/my-sets");
        const payload = await response.json();
        const list: MyVocabSet[] = Array.isArray(payload?.data) ? payload.data : [];
        if (!active) return;
        setSets(list);
        if (list.length > 0) setSetId(String(list[0].id));
      } catch {
        if (active) setSets([]);
      } finally {
        if (active) setLoadingSets(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [entries.length]);

  const allSelected = entries.length > 0 && selected.size === entries.length;

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(entries.map((entry) => entry.id)));
  };

  const toggleEntry = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addSelected = async () => {
    const targets = entries.filter((entry) => selected.has(entry.id));
    if (targets.length === 0) return;
    setSaving(true);
    setStatus("");
    try {
      let targetSetId = setId;
      let targetSetName = sets.find((set) => String(set.id) === setId)?.title ?? "bộ từ";
      if (!targetSetId) {
        const createdPayload = await postTool("/api/vocab/my-sets", {
          title: "Từ vựng luyện đề TOEIC",
          description: "Từ vựng lưu nhanh trong quá trình luyện đề Nghe & Đọc",
        });
        const createdSet = createdPayload?.data as MyVocabSet | undefined;
        if (!createdSet?.id) throw new Error("Could not create set");
        targetSetId = String(createdSet.id);
        targetSetName = createdSet.title || "Từ vựng luyện đề TOEIC";
        setSets((prev) => [createdSet, ...prev]);
        setSetId(targetSetId);
      }
      const rowsText = vocabularyRowsText(targets);
      const payload = await postTool(`/api/vocab/my-sets/${targetSetId}`, {
        action: "manual",
        rowsText,
      });
      const count = payload?.data?.count;
      setStatus(`Đã thêm ${typeof count === "number" ? count : targets.length} từ vào "${targetSetName}".`);
      setSelected(new Set());
    } catch {
      setStatus("Không thêm được từ vựng.");
    } finally {
      setSaving(false);
    }
  };

  if (entries.length === 0) {
    return (
      <section aria-label="Từ vựng nên học" className="rounded-2xl border border-warning-line bg-warning-soft p-4 text-warning-ink">
        <strong className="text-base">Từ vựng nên học</strong>
        <p className="mt-2 text-sm">Chưa có từ vựng hợp lệ cho câu này.</p>
      </section>
    );
  }

  return (
    <section aria-label="Từ vựng nên học" className="overflow-hidden rounded-2xl border border-warning-line bg-warning-soft text-warning-ink">
      <div className="flex items-center justify-between gap-3 border-b border-warning-line px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-warning-soft text-sm font-extrabold text-warning-ink">
            □
          </span>
          <strong className="text-base">Từ vựng nên học</strong>
        </div>
        <button
          type="button"
          onClick={() => setShowDetails((open) => !open)}
          className="rounded-full border border-warning-line bg-surface px-3 py-1 text-xs font-extrabold text-warning-ink"
        >
          {showDetails ? "Ẩn chi tiết" : "Xem chi tiết"}
        </button>
      </div>

      <div className="m-3 overflow-hidden rounded-xl border border-warning-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-warning-line p-3">
          <button
            type="button"
            onClick={toggleAll}
            className="rounded-xl border border-warning-line bg-surface px-4 py-2 text-sm font-extrabold text-warning-ink"
          >
            {allSelected ? "Bỏ chọn" : "Chọn tất cả"}
          </button>
          {loadingSets ? (
            <span className="text-sm font-bold text-warning-ink">Đang tải bộ từ...</span>
          ) : sets.length === 0 ? (
            <>
              <button
                type="button"
                onClick={addSelected}
                disabled={selected.size === 0 || saving}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-gold-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Đang tạo & thêm..." : "Tạo nhanh bộ từ & Lưu"}
              </button>
              <Link
                href="/vocab"
                className="rounded-xl border border-warning-line bg-surface px-4 py-2 text-sm font-extrabold text-warning-ink"
              >
                Tạo bộ từ của tôi
              </Link>
            </>
          ) : (
            <>
              <select
                value={setId}
                onChange={(event) => setSetId(event.target.value)}
                className="rounded-xl border border-warning-line bg-surface px-3 py-2 text-sm font-extrabold text-warning-ink"
                aria-label="Chọn bộ từ của tôi"
              >
                {sets.map((set) => (
                  <option key={set.id} value={String(set.id)}>
                    {set.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addSelected}
                disabled={selected.size === 0 || saving || !setId}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-gold-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Đang thêm..." : "Thêm vào bộ từ của tôi"}
              </button>
            </>
          )}
          {status && <span className="text-sm font-bold text-warning-ink">{status}</span>}
        </div>

        <div className="divide-y divide-line">
          {entries.map((entry) => (
            <label key={entry.id} className="flex cursor-pointer items-start gap-3 px-4 py-4">
              <input
                type="checkbox"
                aria-label={`Chọn từ ${entry.word}`}
                checked={selected.has(entry.id)}
                onChange={() => toggleEntry(entry.id)}
                className="mt-1 h-5 w-5 rounded border-warning-line"
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-base text-ink">{entry.word}</strong>
                  {entry.partOfSpeech && <em className="text-sm text-warning-ink">({entry.partOfSpeech})</em>}
                  {entry.level && <span className="rounded-md bg-teal-soft px-2 py-0.5 text-xs font-extrabold text-teal-ink">{entry.level}</span>}
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-ink">{entry.meaning}</span>
                {showDetails && entry.raw !== `${entry.word} ${entry.meaning}` && (
                  <span className="mt-2 block whitespace-pre-wrap text-xs text-muted">{entry.raw}</span>
                )}
              </span>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

function AnswerOption({
  questionId,
  optionKey,
  text,
  translation,
  showOptionText,
  correctAnswer,
  selected,
  mode,
  assist,
  revealedIndexes,
  fillValues,
  onReveal,
  onFillValue,
  onAnswer,
}: {
  questionId: string;
  optionKey: string;
  text: string;
  translation?: string;
  showOptionText: boolean;
  correctAnswer: string;
  selected: string | null;
  mode: PracticeMode;
  assist: number;
  revealedIndexes: number[];
  fillValues: Record<string, string>;
  onReveal: (tokenIndexes: number[]) => void;
  onFillValue: (key: string, value: string) => void;
  onAnswer: () => void;
}) {
  const isSelected = selected === optionKey;
  const isCorrectChoice = selected != null && correctAnswer === optionKey;
  const isWrongChoice = isSelected && selected !== correctAnswer;
  const hasOptionText = hasMeaningfulOptionText(text, optionKey);
  const isAnswered = selected != null;
  const showNormalText = showOptionText && hasOptionText && (mode === "normal" || isAnswered);
  const showBilingualText = showOptionText && !isAnswered && mode === "bilingual" && (hasOptionText || Boolean(translation));
  const showMaskedText = showOptionText && !isAnswered && hasOptionText && (mode === "fill" || mode === "flip");
  const stateClass = isCorrectChoice
    ? "border-success-line bg-success-soft text-success-ink"
    : isWrongChoice
      ? "border-danger-line bg-danger-soft text-danger-ink"
      : "border-control-line bg-surface text-ink hover:border-primary";

  return (
    <div
      role="radio"
      data-answer-state={isCorrectChoice ? "correct" : isWrongChoice ? "wrong" : "idle"}
      aria-checked={isSelected}
      tabIndex={0}
      onClick={() => {
        if (!selected) onAnswer();
      }}
      onKeyDown={(event) => {
        if (!selected && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onAnswer();
        }
      }}
      className={`practice-answer flex w-full cursor-pointer items-start gap-4 rounded-xl border px-5 py-3 text-left text-base font-semibold transition-colors ${stateClass}`}
    >
      <input
        type="radio"
        checked={isSelected}
        readOnly
        tabIndex={-1}
        className="mt-1"
        aria-label={`Đáp án ${optionKey}`}
      />
      <span className="min-w-10">({optionKey})</span>
      <span className="min-w-0 flex-1">
        {showNormalText && <span>{text}</span>}
        {showBilingualText && (
          <>
            {hasOptionText && <span>{text}</span>}
            {translation && <span className="mt-2 block text-sm font-bold text-ink">{translation}</span>}
          </>
        )}
        {showMaskedText && mode === "fill" && (
          <MaskedText
            questionId={questionId}
            optionKey={optionKey}
            text={text}
            assist={assist}
            variant="fill"
            revealedIndexes={revealedIndexes}
            fillValues={fillValues}
            onReveal={onReveal}
            onFillValue={onFillValue}
          />
        )}
        {showMaskedText && mode === "flip" && (
          <MaskedText
            questionId={questionId}
            optionKey={optionKey}
            text={text}
            assist={assist}
            variant="flip"
            revealedIndexes={revealedIndexes}
            fillValues={fillValues}
            onReveal={onReveal}
            onFillValue={onFillValue}
          />
        )}
      </span>
    </div>
  );
}

function MaskedText({
  questionId,
  optionKey,
  text,
  assist,
  variant,
  revealedIndexes,
  fillValues,
  onReveal,
  onFillValue,
}: {
  questionId: string;
  optionKey: string;
  text: string;
  assist: number;
  variant: "fill" | "flip";
  revealedIndexes: number[];
  fillValues: Record<string, string>;
  onReveal: (tokenIndexes: number[]) => void;
  onFillValue: (key: string, value: string) => void;
}) {
  const tokens = useMemo(() => tokenize(text), [text]);
  const hiddenIndexes = useMemo(() => chooseHiddenIndexes(tokens, assist), [assist, tokens]);
  const hiddenSet = useMemo(() => new Set(hiddenIndexes), [hiddenIndexes]);
  const revealedSet = useMemo(() => new Set(revealedIndexes), [revealedIndexes]);

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-2">
      {tokens.map((token, index) => {
        if (token.type === "space") return <span key={index}> </span>;
        if (!hiddenSet.has(index)) return <span key={index}>{token.value}</span>;
        if (revealedSet.has(index)) {
          return variant === "flip" ? (
            <span key={index} className="rounded-lg border border-success-line bg-success-soft px-3 py-1 text-success-ink">
              {token.value}
            </span>
          ) : (
            <span key={index}>{token.value}</span>
          );
        }
        if (variant === "fill") {
          const key = fillKey(questionId, optionKey, index);
          const value = fillValues[key] ?? "";
          const normalizedValue = normalizeWord(value);
          const normalizedAnswer = normalizeWord(token.value);
          const checkedClass = !normalizedValue
            ? "border-control-line bg-surface"
            : normalizedValue === normalizedAnswer
              ? "border-success-line bg-success-soft"
              : "border-danger-line bg-danger-soft";
          return (
            <input
              key={index}
              value={value}
              data-feedback={!normalizedValue ? "idle" : normalizedValue === normalizedAnswer ? "correct" : "wrong"}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onChange={(event) => onFillValue(key, event.target.value)}
              className={`practice-word-input mx-1 h-8 rounded-lg border px-2 text-sm ${checkedClass}`}
              style={{ width: Math.max(48, token.value.length * 12) }}
              autoComplete="off"
              spellCheck={false}
              aria-label="Điền từ còn thiếu"
            />
          );
        }
        return (
          <button
            key={index}
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onReveal([index]);
            }}
            className="practice-hidden-word mx-1 rounded-lg border border-teal-line bg-teal-soft px-3 py-1 tracking-[0.25em] text-teal-ink"
            aria-label="Lật từ"
          >
            {"•".repeat(Math.max(3, Math.min(token.value.length, 10)))}
          </button>
        );
      })}
    </span>
  );
}

function ToolBox({
  title,
  placeholder,
  textareaName,
  status,
  onSubmit,
  secondaryInput = false,
}: {
  title: string;
  placeholder: string;
  textareaName: string;
  status: string;
  onSubmit: (form: FormData) => Promise<void>;
  secondaryInput?: boolean;
}) {
  return (
    <form
      className="mt-4 rounded-xl border border-line bg-surface p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        await onSubmit(new FormData(event.currentTarget));
      }}
    >
      <h3 className="font-extrabold text-ink">{title}</h3>
      <textarea
        name={textareaName}
        className="mt-3 w-full rounded-lg border border-line p-3 text-sm"
        rows={3}
        placeholder={placeholder}
      />
      {secondaryInput && (
        <input
          name="meaning"
          className="mt-3 w-full rounded-lg border border-line p-3 text-sm"
          placeholder="Nghĩa"
          autoComplete="off"
        />
      )}
      <button className="mt-3 rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-gold-ink" type="submit">
        Lưu
      </button>
      {status && <small className="ml-3 text-sm font-bold text-muted">{status}</small>}
    </form>
  );
}

function revealNextWords(
  question: DauToeicQuestion,
  partNum: number,
  mode: PracticeMode,
  assist: number,
  revealedMap: Record<string, number[]>,
  setRevealedMap: React.Dispatch<React.SetStateAction<Record<string, number[]>>>,
  count: number,
) {
  if (mode !== "fill" && mode !== "flip") return;
  let remaining = count;
  const additions: Record<string, number[]> = {};
  for (const option of questionOptions(question, partNum)) {
    if (!hasMeaningfulOptionText(option.text, option.key)) continue;
    if (remaining <= 0) break;
    const key = maskKey(question.id, option.key);
    const already = new Set([...(revealedMap[key] ?? []), ...(additions[key] ?? [])]);
    const indexes = chooseHiddenIndexes(tokenize(option.text), assist);
    for (const index of indexes) {
      if (remaining <= 0) break;
      if (already.has(index)) continue;
      additions[key] = [...(additions[key] ?? []), index];
      already.add(index);
      remaining -= 1;
    }
  }
  if (Object.keys(additions).length === 0) return;
  setRevealedMap((prev) => {
    const next = { ...prev };
    for (const [key, indexes] of Object.entries(additions)) {
      next[key] = mergeIndexes(next[key], indexes);
    }
    return next;
  });
}

function revealAllWords(
  question: DauToeicQuestion,
  partNum: number,
  assist: number,
  setRevealedMap: React.Dispatch<React.SetStateAction<Record<string, number[]>>>,
) {
  const additions: Record<string, number[]> = {};
  for (const option of questionOptions(question, partNum)) {
    if (!hasMeaningfulOptionText(option.text, option.key)) continue;
    additions[maskKey(question.id, option.key)] = chooseHiddenIndexes(tokenize(option.text), assist);
  }
  setRevealedMap((prev) => {
    const next = { ...prev };
    for (const [key, indexes] of Object.entries(additions)) {
      next[key] = mergeIndexes(next[key], indexes);
    }
    return next;
  });
}

function questionOptions(question: DauToeicQuestion, partNum = question.part ?? 1): Array<{ key: string; text: string }> {
  return [
    { key: "A", text: question.optionA },
    { key: "B", text: question.optionB },
    { key: "C", text: question.optionC },
    { key: "D", text: question.optionD },
  ]
    .filter((option): option is { key: string; text: string } => {
      if (partNum === 2 && option.key === "D") return false;
      return Boolean(cleanDisplayText(option.text));
    })
    .map((option) => ({ ...option, text: cleanDisplayText(option.text) }));
}

function shouldShowOptionText(partNum: number, mode: PracticeMode) {
  if (partNum >= 3) return true;
  return mode === "bilingual" || mode === "fill" || mode === "flip";
}

function hasMeaningfulOptionText(text: string, optionKey: string) {
  const cleaned = cleanDisplayText(text);
  if (!cleaned) return false;
  const normalized = cleaned.replace(/[().\s]/g, "").toUpperCase();
  return normalized !== optionKey;
}

function normalizeQuestionText(partNum: number, value: string | null | undefined, index: number): string {
  if (partNum === 1 || partNum === 2) return "";
  const cleaned = removeScriptBlock(cleanDisplayText(value));
  return cleaned || `Question ${index}`;
}

function removeScriptBlock(value: string): string {
  const text = value.trim();
  if (!text) return "";
  const scriptIndex = text.search(/\bSCRIPT\s*:/i);
  if (scriptIndex < 0) return text;
  const afterQuestionMarker = text
    .slice(scriptIndex)
    .match(/\b(?:QUESTION|QUESTIONS)\s*:?\s*([\s\S]+)/i);
  if (afterQuestionMarker?.[1]?.trim()) return afterQuestionMarker[1].trim();
  return text.slice(0, scriptIndex).trim();
}

function cleanDisplayText(value: string | null | undefined): string {
  if (!value?.trim()) return "";
  return decodeHtmlEntities(
    value
      .replace(/<\s*br\s*\/?\s*>/gi, "\n")
      .replace(/<\s*\/(?:p|div|h[1-6]|li|tr|blockquote)\s*>/gi, "\n")
      .replace(/<\s*\/(?:td|th)\s*>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim(),
  );
}

function decodeHtmlEntities(value: string): string {
  return decodeHTML(value);
}




function chooseHiddenIndexes(tokens: Token[], percent: number) {
  const eligible = tokens
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => token.type === "word" && normalizeWord(token.value).length > 0);
  if (eligible.length === 0) return [];
  const count = Math.min(eligible.length, Math.max(1, Math.ceil(eligible.length * (percent / 100))));
  if (count >= eligible.length) return eligible.map(({ index }) => index);
  if (count === 1) {
    return [[...eligible].sort((left, right) => scoreWord(right.token.value) - scoreWord(left.token.value))[0].index];
  }
  const selected = new Set<number>();
  for (let step = 0; step < count; step += 1) {
    const position = Math.round(step * ((eligible.length - 1) / (count - 1)));
    selected.add(eligible[position].index);
  }
  for (const { index } of eligible) {
    if (selected.size >= count) break;
    selected.add(index);
  }
  return Array.from(selected).sort((left, right) => left - right);
}

function tokenize(text: string): Token[] {
  const matches = text.match(/[A-Za-z]+(?:['’\-][A-Za-z]+)?|\s+|./g) || [];
  return matches.map((value) => ({
    value,
    type: /^\s+$/.test(value) ? "space" : /^[A-Za-z]+(?:['’\-][A-Za-z]+)?$/.test(value) ? "word" : "punct",
  }));
}

function parseOptionTranslations(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!text) return result;
  const parts = text
    .replace(/\r/g, "\n")
    .split(/\n+|(?=\([A-D]\))/g)
    .map((part) => part.trim())
    .filter(Boolean);
  for (const part of parts) {
    const match = part.match(/^\(?([A-D])\)?[\s.:-]*(.+)$/i);
    if (match) result[match[1].toUpperCase()] = match[2].trim();
  }
  return result;
}

async function postTool(url: string, body: Record<string, unknown>) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { data: { saved: false, message: "Không lưu được." } };
  }
}

function rewindAudio(audio: HTMLAudioElement, seconds: number) {
  audio.currentTime = Math.max(0, audio.currentTime - seconds);
}

function nextPlaybackRate(rate: number) {
  if (rate < 1) return 1;
  if (rate < 1.25) return 1.25;
  if (rate < 1.5) return 1.5;
  return 0.75;
}

function mergeIndexes(existing: number[] | undefined, additions: number[]) {
  return Array.from(new Set([...(existing ?? []), ...additions])).sort((left, right) => left - right);
}

function fillKey(questionId: string, optionKey: string, tokenIndex: number) {
  return `${questionId}:${optionKey}:${tokenIndex}`;
}

function maskKey(questionId: string, optionKey: string) {
  return `${questionId}:${optionKey}`;
}

function firstText(...values: Array<string | null | undefined>) {
  const value = values.find((candidate) => candidate && String(candidate).trim().length > 0);
  return value == null ? "" : String(value).trim();
}

function normalizeWord(value: string | null | undefined) {
  return (value || "").trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
}

function normalizeAnswer(value: string | null | undefined) {
  return (value || "").trim().toUpperCase();
}

function normalizeMode(value: string): PracticeMode {
  return value === "bilingual" || value === "fill" || value === "flip" ? value : "normal";
}

function scoreWord(word: string) {
  const normalized = normalizeWord(word);
  const suffixBoost = /(ing|tion|ment|able|ive|ous|ed|ly)$/.test(normalized) ? 3 : 0;
  return normalized.length + suffixBoost;
}

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function isTypingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
