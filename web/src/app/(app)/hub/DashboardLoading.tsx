import styles from "./dashboard.module.css";
import { StudyCompanion } from "./DashboardArt";
import CompanionEncouragement from "./CompanionEncouragement";

function Block({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`${styles.skeletonBlock} ${className}`} />;
}

export default function DashboardLoading() {
  return (
    <main aria-busy="true" className={`${styles.dashboard} ${styles.page} flex-1 overflow-y-auto`}>
      <p role="status" className="sr-only">Đang tải Trang chủ…</p>
      <div className={styles.container}>
        <div aria-hidden="true" className={styles.topline}>
          <span className={styles.toplineEyebrow}>KHÔNG GIAN HỌC TẬP CÁ NHÂN</span>
          <div className={styles.skillSwitch}>
            {["Nghe", "Đọc", "Từ vựng", "Đề thi"].map((label) => (
              <span key={label} style={{ padding: "6px 14px", fontSize: "0.76rem", fontWeight: 700, color: "var(--muted)" }}>
                {label}
              </span>
            ))}
          </div>
        </div>

        <section aria-hidden="true" className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}><span className={styles.liveDot} /> ENGLISHGO CÙNG BẠN</span>
            <h1><span className={styles.heroName}>Chào bạn,</span> luyện tiếp thôi<span>.</span></h1>
            <p>Mỗi ngày một chút, bám sát lộ trình để chạm mốc TOEIC nhẹ nhàng hơn.</p>
          </div>
          <div className={styles.heroCompanionArea}>
            <div className={`${styles.companion} mascot-float`}><StudyCompanion /></div>
            <CompanionEncouragement />
          </div>
        </section>

        <section aria-hidden="true" className={styles.roadmapSection}>
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.sectionEyebrow}>01 / LỘ TRÌNH CÁ NHÂN HÓA</span>
              <h2>Lộ trình chinh phục TOEIC</h2>
            </div>
          </div>
          <div className={styles.roadmapCard}>
            <div className={styles.roadmapTrackWrap}>
              <div className={styles.roadmapProgressRail}><span style={{ width: "30%" }} /></div>
              <div className={styles.roadmapStages}>
                {["0 – 450", "450 – 650", "650 – 800", "800 – 990"].map((band, index) => (
                  <div key={band} className={styles.stageTab}>
                    <div className={styles.stageTabTop}>
                      <span className={styles.stageDot}>{index + 1}</span>
                      <span className={styles.stageBand}>{band}</span>
                    </div>
                    <Block />
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.roadmapBody}>
              <div className={styles.roadmapStepsGrid}>
                {[1, 2, 3].map((step) => (
                  <div key={step} className={styles.roadmapStepCard}>
                    <Block />
                    <Block />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-hidden="true" className={styles.goalsBlock}>
          <div className={styles.goals}>
            <div className={styles.goalsSummary}>
              <span className={styles.goalsPill}>TỪNG BƯỚC MỖI NGÀY</span>
              <h3>Tiến độ trong ngày</h3>
              <div className={styles.goalCount}><strong>—<span>/5</span></strong><span>mục tiêu hoàn thành</span></div>
            </div>
            <div className={styles.goalsDetail}>
              <h3>Hôm nay bạn sẽ…</h3>
              <div className={styles.goalRows}>
                {["Đọc", "Nghe", "Từ vựng", "Luyện đề", "Video"].map((label) => (
                  <div key={label} className={styles.goalRow}>
                    <div style={{ flex: 1 }}>
                      <div className={styles.goalRowHeading}><strong>{label}</strong><span>—</span></div>
                      <div className={styles.progressTrack} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-hidden="true" className={styles.overview}>
          {["Điểm số của bạn", "Điểm còn thiếu", "Số ngày đến ngày thi", "Động lực học"].map((label) => (
            <div key={label} className={styles.overviewCard}>
              <h2>{label}</h2>
              <Block className={styles.skeletonOverview} />
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
