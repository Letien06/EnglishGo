"use client";

import Link from "next/link";
import { useState } from "react";
import type { DashboardMetrics, DashboardResumeDraft } from "@/lib/dashboard-model";
import { DashboardIcon, type DashboardIconName } from "./DashboardArt";
import styles from "./dashboard.module.css";

interface RoadmapStep {
  title: string;
  subtitle: string;
  href: string;
  tag: string;
  icon: DashboardIconName;
  tone: "gold" | "teal" | "sky" | "coral" | "plum";
}

interface RoadmapStage {
  id: number;
  band: string;
  minScore: number;
  maxScore: number;
  title: string;
  summary: string;
  dailyPace: string;
  steps: RoadmapStep[];
}

const STAGES: readonly RoadmapStage[] = [
  {
    id: 1,
    band: "0 – 450",
    minScore: 0,
    maxScore: 450,
    title: "Xây nền vững chắc",
    summary: "Nắm từ vựng TOEIC cốt lõi, ngữ pháp nền tảng và làm quen nhịp nghe Part 1–2.",
    dailyPace: "20–30 phút/ngày · 15 từ mới + 1 bài Part 1 + 10 câu Ngữ pháp",
    steps: [
      { title: "Học bộ từ vựng TOEIC nền tảng", subtitle: "Ghi nhớ bằng Flashcard lặp lại ngắt quãng SM-2", href: "/vocab", tag: "Từ vựng", icon: "vocab", tone: "gold" },
      { title: "Nắm chắc Ngữ pháp trọng tâm", subtitle: "15 chủ điểm trọng tâm hay ra nhất trong Part 5", href: "/read/grammar", tag: "Ngữ pháp", icon: "reading", tone: "teal" },
      { title: "Luyện Nghe Part 1: Mô tả tranh", subtitle: "Bắt động từ hành động & danh từ vị trí quen thuộc", href: "/listen?part=part1", tag: "Part 1", icon: "listening", tone: "sky" },
    ],
  },
  {
    id: 2,
    band: "450 – 650",
    minScore: 450,
    maxScore: 650,
    title: "Tăng tốc kỹ năng",
    summary: "Nâng phản xạ Hỏi–Đáp Part 2, Hội thoại Part 3 và làm chủ tốc độ Part 5–6.",
    dailyPace: "30–40 phút/ngày · 20 câu Nghe + 20 câu Đọc + Ôn từ đến hạn",
    steps: [
      { title: "Luyện Nghe Part 2 & Part 3", subtitle: "Nhận diện bẫy đồng âm và câu trả lời gián tiếp", href: "/listen?part=part2", tag: "Nghe sâu", icon: "listening", tone: "sky" },
      { title: "Luyện Đọc Part 5 & Part 6", subtitle: "Tối ưu tốc độ chọn từ loại, thì và điền đoạn văn", href: "/read?part=part5", tag: "Part 5–6", icon: "reading", tone: "teal" },
      { title: "Ôn từ đến hạn & câu làm sai", subtitle: "Củng cố lại các điểm yếu để không mất điểm oan", href: "/vocab/review", tag: "Ôn tập", icon: "target", tone: "gold" },
    ],
  },
  {
    id: 3,
    band: "650 – 800",
    minScore: 650,
    maxScore: 800,
    title: "Bứt phá điểm cao",
    summary: "Chinh phục bài nói dài Part 4, đọc hiểu đa đoạn Part 7 và luyện nghe chép sâu.",
    dailyPace: "40–50 phút/ngày · Nghe chép + Part 7 + Luyện viết tư duy",
    steps: [
      { title: "Nghe chép từng câu (Audio Dictation)", subtitle: "Gỡ nút thắt nối âm, nuốt âm trong hội thoại thực tế", href: "/listen/audio-dictation", tag: "Nghe chép", icon: "listening", tone: "sky" },
      { title: "Chinh phục Đọc hiểu Part 7", subtitle: "Rèn kỹ năng scan/skim và liên kết thông tin đa đoạn", href: "/read?part=part7", tag: "Part 7", icon: "reading", tone: "teal" },
      { title: "Luyện Viết phản hồi AI", subtitle: "Củng cố cấu trúc câu và vốn diễn đạt chuyên nghiệp", href: "/ai/writing", tag: "AI Writing", icon: "writing", tone: "plum" },
    ],
  },
  {
    id: 4,
    band: "800 – 990",
    minScore: 800,
    maxScore: 990,
    title: "Về đích & Thi thử",
    summary: "Luyện đề Full Test 200 câu đúng áp lực thời gian và rà soát toàn bộ lỗ hổng cuối.",
    dailyPace: "45–60 phút/ngày · 1 Mini/Full Test + Chữa kỹ từng câu sai",
    steps: [
      { title: "Làm đề thi thử TOEIC chuẩn", subtitle: "Căn giờ 120 phút thật và phân tích điểm từng Part", href: "/practice", tag: "Full Test", icon: "practice", tone: "coral" },
      { title: "Vá lỗi sai & ôn từ học thuật", subtitle: "Xử lý dứt điểm nhóm câu hay nhầm và từ đồng nghĩa", href: "/vocab/review", tag: "Vá lỗ hổng", icon: "target", tone: "gold" },
      { title: "Nghe chép Video thực tế", subtitle: "Giữ độ nhạy tai ở tốc độ nói tự nhiên của người bản xứ", href: "/listen/dictation", tag: "Video", icon: "video", tone: "plum" },
    ],
  },
];

function stageIndexForScore(score: number | null): number {
  if (score == null || score < 450) return 0;
  if (score < 650) return 1;
  if (score < 800) return 2;
  return 3;
}

export default function StudyRoadmap({
  currentScore,
  targetScore,
  daysToExam,
  today,
  dueVocabWords = 0,
  resumeDraft,
}: {
  currentScore: number | null;
  targetScore: number;
  daysToExam: number | null;
  today: DashboardMetrics;
  dueVocabWords?: number;
  resumeDraft?: DashboardResumeDraft | null;
}) {
  const activeIndex = stageIndexForScore(currentScore);
  const targetIndex = stageIndexForScore(Math.max(0, targetScore - 1));
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const viewIndex = selectedIndex ?? activeIndex;
  const stage = STAGES[viewIndex];

  const remainingScore = currentScore == null ? null : Math.max(0, targetScore - currentScore);
  const progressPercent = currentScore == null
    ? 8
    : Math.min(100, Math.max(8, Math.round((currentScore / Math.max(1, targetScore)) * 100)));

  const nextAction = resumeDraft
    ? {
        label: `Tiếp tục: ${resumeDraft.title}`,
        detail: resumeDraft.answeredCount > 0 ? `Bạn đã làm ${resumeDraft.answeredCount} câu — hoàn thành nốt nhé!` : "Quay lại bài đang làm dở ngay.",
        href: resumeDraft.href,
      }
    : dueVocabWords > 0
      ? {
          label: `Ôn ${dueVocabWords} từ vựng đến hạn`,
          detail: "Ôn đúng điểm rơi trí nhớ giúp nhớ lâu gấp đôi.",
          href: "/vocab/review",
        }
      : (today.listening ?? 0) === 0
        ? {
            label: "Mở bài Luyện Nghe hôm nay",
            detail: "Khởi động 10 phút nghe để bắt nhịp học siêu êm.",
            href: activeIndex === 0 ? "/listen?part=part1" : activeIndex === 1 ? "/listen?part=part2" : "/listen?part=part3",
          }
        : {
            label: stage.steps[0].title,
            detail: stage.steps[0].subtitle,
            href: stage.steps[0].href,
          };

  const paceNote =
    daysToExam != null && daysToExam > 0 && remainingScore != null && remainingScore > 0
      ? `Còn ${daysToExam} ngày · cần +${remainingScore} điểm (≈ +${Math.max(5, Math.ceil((remainingScore / daysToExam) * 7))} điểm/tuần)`
      : currentScore == null
        ? "Chưa nhập điểm đầu vào · bạn có thể nhập ở bảng bên hoặc làm thử 1 đề để định vị chặng"
        : remainingScore === 0
          ? "Bạn đã chạm mốc mục tiêu! Tiếp tục duy trì phong độ hoặc nâng mục tiêu cao hơn nhé."
          : `Đang ở Chặng ${activeIndex + 1}/4 · cần +${remainingScore} điểm để chạm mốc ${targetScore}`;

  return (
    <section className={styles.roadmapSection} aria-label="Lộ trình học TOEIC">
      <div className={styles.sectionHeader}>
        <div>
          <span className={styles.sectionEyebrow}>01 / LỘ TRÌNH CÁ NHÂN HÓA</span>
          <h2>Lộ trình chinh phục {targetScore} TOEIC</h2>
        </div>
        <p className={styles.roadmapPace}>{paceNote}</p>
      </div>

      <div className={styles.roadmapCard}>
        <div className={styles.roadmapTrackWrap}>
          <div className={styles.roadmapProgressRail} aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <div className={styles.roadmapStages} role="tablist" aria-label="Các chặng lộ trình TOEIC">
            {STAGES.map((entry, index) => {
              const isDone = currentScore != null && index < activeIndex;
              const isCurrent = index === activeIndex;
              const isTarget = index === targetIndex;
              const isSelected = index === viewIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-state={isDone ? "done" : isCurrent ? "current" : "upcoming"}
                  className={`${styles.stageTab} ${isSelected ? styles.stageTabSelected : ""}`}
                  onClick={() => setSelectedIndex(index)}
                >
                  <div className={styles.stageTabTop}>
                    <span className={styles.stageDot}>
                      {isDone ? <DashboardIcon name="check" /> : entry.id}
                    </span>
                    <span className={styles.stageBand}>{entry.band}</span>
                    {isCurrent && <span className={styles.stagePillCurrent}>Đang học</span>}
                    {!isCurrent && isTarget && <span className={styles.stagePillTarget}>Mục tiêu</span>}
                  </div>
                  <strong>{entry.title}</strong>
                  <small>{isDone ? "Đã vượt qua mốc này" : isCurrent ? "Trọng tâm hiện tại" : "Chặng tiếp theo"}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.roadmapBody}>
          <div className={styles.roadmapDetailHead}>
            <div>
              <span className={styles.roadmapStageBadge}>
                Chặng {stage.id} · Mốc {stage.band} điểm
              </span>
              <h3>{stage.title}</h3>
              <p>{stage.summary}</p>
            </div>
            <div className={styles.roadmapNextBox}>
              <span className={styles.roadmapNextLabel}>GỢI Ý NGAY BÂY GIỜ</span>
              <strong>{nextAction.label}</strong>
              <p>{nextAction.detail}</p>
              <Link href={nextAction.href} className={styles.brandButton}>
                Bắt đầu bước này <DashboardIcon name="arrow" />
              </Link>
            </div>
          </div>

          <div className={styles.roadmapStepsGrid}>
            {stage.steps.map((step, idx) => (
              <Link key={step.title} href={step.href} className={styles.roadmapStepCard} data-tone={step.tone}>
                <div className={styles.roadmapStepHead}>
                  <span className={styles.roadmapStepIcon}>
                    <DashboardIcon name={step.icon} />
                  </span>
                  <span className={styles.roadmapStepTag}>
                    Bước {idx + 1} · {step.tag}
                  </span>
                </div>
                <h4>{step.title}</h4>
                <p>{step.subtitle}</p>
                <span className={styles.roadmapStepCta}>
                  Vào học ngay <DashboardIcon name="arrow" />
                </span>
              </Link>
            ))}
          </div>

          <div className={styles.roadmapFooterNote}>
            <DashboardIcon name="clock" />
            <span>Nhịp học đề xuất cho chặng này: <strong>{stage.dailyPace}</strong></span>
          </div>
        </div>
      </div>
    </section>
  );
}
