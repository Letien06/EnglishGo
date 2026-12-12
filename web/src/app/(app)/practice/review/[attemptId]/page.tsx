import Link from "@/components/IntentLink";
import PracticePageHeading from "../../PracticePageHeading";
import styles from "../../../listen/_components/listening.module.css";
import { requireUserForRead } from "@/lib/auth/session";
import { getAttemptReview } from "@/lib/services/practice";
import type { PracticeSkillBreakdown } from "@/lib/services/practice";
import ReviewBackGuard from "../ReviewBackGuard";
import ReportQuestionButton from "./ReportQuestionButton";
import { formatPracticeLabel } from "@/lib/practice-label";
import SelectionDictionary from "@/components/SelectionDictionary";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ attemptId: string }>;
  searchParams: Promise<{ filter?: string; part?: string }>;
}

export default async function PracticeReviewPage({ params, searchParams }: Props) {
  const user = await requireUserForRead();
  const { attemptId } = await params;
  const { filter, part } = await searchParams;
  const review = await getAttemptReview(user.uid, Number(attemptId));
  const attempt = review.attempt;
  const selectedPart = part && /^[1-7]$/.test(part) ? Number(part) : null;
  const isUnansweredAnswer = (answer: (typeof review.answers)[number]) =>
    !answer.correct && answer.selectedOptionId == null && !answer.selectedAnswer;
  const unansweredAnswers = review.answers.filter(isUnansweredAnswer);
  const wrongAnswers = review.answers.filter((answer) => !answer.correct && !isUnansweredAnswer(answer));
  const statusFiltered = filter === "wrong"
    ? wrongAnswers
    : filter === "unanswered"
      ? unansweredAnswers
      : review.answers;
  const filteredAnswers = selectedPart != null
    ? statusFiltered.filter((answer) => answer.part === selectedPart)
    : statusFiltered;
  const scoreBreakdown = attempt.scoreBreakdown;
  const accuracy = attempt.questionCount > 0 ? Math.round((attempt.correctCount * 100) / attempt.questionCount) : 0;
  const retryHref = `/practice/session/${attempt.testId}?mode=${attempt.mode}&parts=${attempt.parts.join(",")}&time=${attempt.durationMinutes}`;
  const buildFilterHref = (nextFilter?: string | null, nextPart?: number | null) => {
    const query = new URLSearchParams();
    if (nextFilter) query.set("filter", nextFilter);
    if (nextPart != null) query.set("part", String(nextPart));
    const qs = query.toString();
    return `/practice/review/${attempt.attemptId}${qs ? `?${qs}` : ""}#review-answers`;
  };

  return (
    <>
      <ReviewBackGuard />
      <main className={`${styles.dashboard} w-full min-w-0 flex-1 space-y-6`}>
        <PracticePageHeading title="Kết quả bài thi" subtitle={formatPracticeLabel(attempt.title)} />
        <div className="mx-auto max-w-4xl space-y-6">
          <section className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-100 text-2xl font-extrabold text-sky-600">
              ✓
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-ink">Hoàn thành bài thi!</h2>
            <p className="mt-1 text-sm text-muted">{formatPracticeLabel(attempt.title)}</p>
          </section>

          <section className="rounded-xl border border-line bg-surface p-8 text-center shadow-sm">
            <strong className="text-6xl text-accent">{attempt.correctCount}</strong>
            <p className="mt-2 text-lg text-ink">/ {attempt.questionCount} câu đúng</p>
            <p className="mt-2 text-sm text-muted">
              ({accuracy}% chính xác · {wrongAnswers.length} chọn sai · {unansweredAnswers.length} bỏ trống)
            </p>
            <div className="mt-5 rounded-xl bg-surface-soft p-4">
              <p className="text-xs font-extrabold uppercase text-muted">Điểm TOEIC ước tính</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">
                {scoreBreakdown.totalProjectedScore != null
                  ? `${scoreBreakdown.totalProjectedScore}/${scoreBreakdown.maxScore}`
                  : `${scoreBreakdown.listening?.projectedScaledScore ?? scoreBreakdown.reading?.projectedScaledScore ?? 5}/495`}
              </p>
              <p className="mt-1 text-xs text-muted">Ước tính theo tỷ lệ đúng; điểm TOEIC thật có thể khác theo từng form đề.</p>
            </div>
            <div className={`mt-5 rounded-xl border px-4 py-3 text-left text-sm ${eligibilityStyle(attempt.leaderboardEligibility)}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{eligibilityTitle(attempt.leaderboardEligibility)}</strong>
                <span className="rounded-full bg-white/70 px-2.5 py-1 text-xs font-extrabold">
                  {scopeLabel(attempt.leaderboardScope)}
                </span>
              </div>
              <p className="mt-1 text-xs">
                {eligibilityDescription(attempt.leaderboardEligibility, attempt.ineligibleReason)}
              </p>
              {attempt.leaderboardScore > 0 ? (
                <p className="mt-2 text-xs font-bold">
                  Điểm xếp hạng: {attempt.leaderboardScore}/{attempt.leaderboardMaxScore}
                </p>
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-bold text-muted">
              <span className="rounded-full bg-surface-soft px-3 py-1">{attempt.mode === "exam" ? "Đề đầy đủ" : `Thi theo ${partLabel(attempt.parts)}`}</span>
              <span className="rounded-full bg-surface-soft px-3 py-1">{attempt.durationMinutes} phút cấu hình</span>
              <span className="rounded-full bg-surface-soft px-3 py-1">{formatElapsed(attempt.elapsedMillis, attempt.durationMinutes, attempt.expired)} đã làm</span>
              {attempt.expired ? <span className="rounded-full bg-red-50 px-3 py-1 text-red-600">Quá giờ</span> : null}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <SkillScoreCard title="Nghe" score={scoreBreakdown.listening} />
            <SkillScoreCard title="Đọc" score={scoreBreakdown.reading} />
          </section>

          <section className="rounded-xl border border-line bg-surface p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-ink">Phân tích theo phần</h2>
            <div className="mt-5 space-y-4">
              {attempt.partBreakdown.length > 0 ? (
                attempt.partBreakdown.map((part) => {
                  const percent = part.total > 0 ? Math.round((part.correct * 100) / part.total) : 0;
                  return (
                    <div key={part.part}>
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-bold text-ink">Phần {part.part}</span>
                        <span className="text-muted">{part.correct}/{part.total} ({percent}%) · ~{part.projectedScaledScore}/495 · ~{part.questionWeight} điểm/câu</span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-soft">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-muted">Chưa có dữ liệu phân tích theo phần.</p>
              )}
            </div>
          </section>

          <section className="flex flex-wrap justify-center gap-3">
            <a href="#review-answers" className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-bold text-ink">
              Xem lại bài thi
            </a>
            <Link href={retryHref} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-bold text-ink">
              Làm lại
            </Link>
            {wrongAnswers.length > 0 ? <Link href={`/practice/review/${attempt.attemptId}?filter=wrong#review-answers`} className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-extrabold text-rose-700">
              Ôn câu sai ({wrongAnswers.length})
            </Link> : null}
            <Link href="/practice" className="rounded-lg bg-accent px-4 py-2 text-sm font-extrabold text-gold-ink">
              Quay lại danh sách
            </Link>
          </section>

          <SelectionDictionary
            learnerId={user.uid}
            vocabulary={null}
            vocabularyPool={[]}
            context={{
              id: `attempt-${attempt.attemptId}`,
              title: `Đề thi · ${formatPracticeLabel(attempt.title)}`,
              sentence: "",
            }}
          >
          <section id="review-answers" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-ink">
                {filter === "wrong"
                  ? `Câu sai cần ôn (${filteredAnswers.length})`
                  : filter === "unanswered"
                    ? `Câu bỏ trống (${filteredAnswers.length})`
                    : `Đáp án (${filteredAnswers.length})`}
              </h2>
              <div className="flex flex-wrap gap-1.5">
                <Link
                  href={buildFilterHref(null, selectedPart)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${!filter ? "bg-primary text-gold-ink" : "border border-line bg-surface text-ink"}`}
                >
                  Tất cả ({review.answers.length})
                </Link>
                <Link
                  href={buildFilterHref("wrong", selectedPart)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${filter === "wrong" ? "bg-rose-600 text-white" : "border border-rose-200 bg-rose-50 text-rose-700"}`}
                >
                  Câu sai ({wrongAnswers.length})
                </Link>
                {unansweredAnswers.length > 0 && (
                  <Link
                    href={buildFilterHref("unanswered", selectedPart)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${filter === "unanswered" ? "bg-amber-600 text-white" : "border border-amber-200 bg-amber-50 text-amber-800"}`}
                  >
                    Bỏ trống ({unansweredAnswers.length})
                  </Link>
                )}
              </div>
            </div>

            {attempt.parts.length > 1 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Lọc theo phần thi">
                <Link
                  href={buildFilterHref(filter ?? null, null)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${selectedPart == null ? "bg-teal-soft text-teal-ink ring-1 ring-teal-line" : "border border-line bg-surface text-muted"}`}
                >
                  Tất cả phần
                </Link>
                {attempt.parts.map((partNum) => (
                  <Link
                    key={partNum}
                    href={buildFilterHref(filter ?? null, partNum)}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${selectedPart === partNum ? "bg-teal-soft text-teal-ink ring-1 ring-teal-line" : "border border-line bg-surface text-muted"}`}
                  >
                    Phần {partNum}
                  </Link>
                ))}
              </div>
            )}

            {filteredAnswers.length === 0 ? (
              <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
                Không có câu hỏi nào khớp với bộ lọc hiện tại.
              </div>
            ) : null}

            {filteredAnswers.map((answer, index) => {
              const displayNumber = answer.orderIndex ?? index + 1;
              const isUnanswered = !answer.correct && answer.selectedOptionId == null && !answer.selectedAnswer;
              return (
                <article key={`${answer.questionId}-${index}`} className="cv-auto-card rounded-xl border border-line bg-surface p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-ink">Câu {displayNumber} <span className="text-xs text-muted">(Phần {answer.part})</span></h2>
                    <p className={`text-sm font-bold ${answer.correct ? "text-green-600" : isUnanswered ? "text-amber-600" : "text-red-600"}`}>
                      {answer.correct ? "Đúng" : isUnanswered ? "Bỏ trống" : "Chọn sai"}
                    </p>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-muted">
                    {isUnanswered ? "Trạng thái: Chưa chọn đáp án" : `Chủ điểm: ${formatWeakTagVi(answer.weakTag, answer.part)}`}
                  </p>
                  {answer.audioUrl ? (
                    <audio controls preload="metadata" src={answer.audioUrl} className="mt-3 w-full max-w-md">
                      Trình duyệt không hỗ trợ phát âm thanh.
                    </audio>
                  ) : null}
                  {answer.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={answer.imageUrl}
                      alt={`Hình minh họa câu ${displayNumber}`}
                      loading="lazy"
                      className="mt-3 max-h-72 rounded-xl border border-line bg-surface-soft object-contain"
                    />
                  ) : null}
                  {answer.passageText ? (
                    <details className="mt-3 rounded-xl border border-line bg-surface-soft p-3 text-sm">
                      <summary className="cursor-pointer font-bold text-ink">Xem đoạn văn / ngữ cảnh (Phần {answer.part})</summary>
                      <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink2">{answer.passageText}</p>
                    </details>
                  ) : null}
                  <p className="mt-3 whitespace-pre-wrap text-sm text-ink">{answer.questionText}</p>
                  <ReportQuestionButton attemptId={attempt.attemptId} questionId={answer.questionId} />
                  <div className="mt-4 space-y-2">
                    {answer.options.map((option) => (
                      <div key={option.id} className={`rounded-lg p-3 text-sm ${answer.selectedOptionId === option.id ? "bg-accent/10 ring-1 ring-accent" : "bg-surface-soft"}`}>
                        <span>{option.content}</span>
                        {option.correct ? <span className="font-semibold text-green-600"> - đáp án đúng</span> : null}
                        {answer.selectedOptionId === option.id ? <span className="text-muted"> - bạn chọn</span> : null}
                      </div>
                    ))}
                  </div>
                  {answer.explanation ? <p className="mt-4 whitespace-pre-wrap text-sm text-muted">{answer.explanation}</p> : null}
                </article>
              );
            })}
          </section>
          </SelectionDictionary>
        </div>
      </main>
    </>
  );
}

function SkillScoreCard({
  title,
  score,
}: {
  title: string;
  score: PracticeSkillBreakdown | null;
}) {
  if (!score) {
    return (
      <section className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <h2 className="font-extrabold text-ink">{title}</h2>
        <p className="mt-3 text-sm text-muted">Chưa làm phần này.</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-ink">{title}</h2>
          <p className="mt-1 text-xs text-muted">Phần {score.selectedParts.join(", ")} · độ phủ {score.coveragePercent}%</p>
        </div>
        <strong className="text-2xl text-accent">~{score.projectedScaledScore}</strong>
      </div>
      <p className="mt-4 text-sm text-ink">
        {score.correct}/{score.total} câu đúng · quy đổi ~{score.equivalentCorrect100}/100 câu trong phần
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-soft">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, score.projectedScaledScore / 4.95))}%` }} />
      </div>
      <p className="mt-3 text-xs text-muted">Mỗi câu trong phần đang làm tương đương khoảng {score.questionWeight} điểm quy đổi nếu dự phóng toàn phần.</p>
    </section>
  );
}

function partLabel(parts: number[]): string {
  if (parts.length === 1) return `Phần ${parts[0]}`;
  return `Phần ${parts.join(", ")}`;
}

function formatElapsed(value: number, durationMinutes?: number, expired?: boolean): string {
  const maxMillis = durationMinutes && durationMinutes > 0 ? durationMinutes * 60_000 : null;
  const clamped = maxMillis != null && value > maxMillis ? maxMillis : value;
  const totalSeconds = Math.max(0, Math.round(clamped / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const overLimit = expired || (maxMillis != null && value > maxMillis);
  return `${minutes} phút ${seconds} giây${overLimit ? " (hết giờ)" : ""}`;
}

function formatWeakTagVi(tag: string | null | undefined, part: number): string {
  const map: Record<string, string> = {
    "part-1-photo-detail": "Nghe mô tả tranh (Part 1)",
    "part-2-question-response": "Hỏi – đáp nhanh (Part 2)",
    "part-3-detail": "Chi tiết hội thoại (Part 3)",
    "part-3-conversation": "Ý chính hội thoại (Part 3)",
    "part-4-purpose": "Mục đích bài nói (Part 4)",
    "part-4-talk-detail": "Chi tiết bài nói ngắn (Part 4)",
    "part-5-clause-connector": "Liên từ & mệnh đề (Part 5)",
    "part-5-verb-form": "Thì & dạng động từ (Part 5)",
    "part-5-noun-determiner": "Từ loại & cấu trúc câu (Part 5)",
    "part-5-grammar": "Ngữ pháp & từ vựng (Part 5)",
    "part-6-text-cohesion": "Liên kết đoạn văn (Part 6)",
    "part-6-sentence-completion": "Hoàn thành đoạn văn (Part 6)",
    "part-7-inference": "Đọc hiểu suy luận (Part 7)",
    "part-7-main-idea": "Ý chính bài đọc (Part 7)",
    "part-7-detail": "Đọc hiểu chi tiết (Part 7)",
  };
  if (tag && map[tag]) return map[tag];
  return `Kỹ năng Phần ${part}`;
}

function eligibilityTitle(value: string): string {
  if (value === "VERIFIED") return "Tính vào bảng xếp hạng";
  if (value === "SUSPICIOUS") return "Không tính bảng xếp hạng";
  return "Lần luyện lại";
}

function eligibilityDescription(value: string, reason: string | null): string {
  if (value === "VERIFIED") {
    return "Bài làm này đủ điều kiện hợp lệ và có thể cập nhật bảng xếp hạng.";
  }
  if (value === "SUSPICIOUS") {
    if (reason === "expired") return "Bài làm quá giờ nên không tính vào bảng xếp hạng chính.";
    if (reason === "too_fast") return "Bài làm nộp quá nhanh nên vẫn được giữ để xem lại, nhưng không tính bảng xếp hạng.";
    return "Bài làm có dấu hiệu bất thường nên không tính vào bảng xếp hạng chính.";
  }
  if (reason === "same_test_retry") {
    return "Đây là lần làm lại cùng đề hoặc cùng phạm vi, vẫn lưu lịch sử và xem lại nhưng không ghi đè bảng xếp hạng hợp lệ.";
  }
  return "Bài luyện từng phần hoặc cấu hình chưa chuẩn chỉ tính vào lịch sử học, không tính bảng xếp hạng chính.";
}

function eligibilityStyle(value: string): string {
  if (value === "VERIFIED") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (value === "SUSPICIOUS") return "border-red-200 bg-red-50 text-red-800";
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function scopeLabel(value: string): string {
  if (value === "LISTENING") return "Nghe";
  if (value === "READING") return "Đọc";
  if (value === "EXAM") return "Đề thi";
  return "Luyện tập";
}
