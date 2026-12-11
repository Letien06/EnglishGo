import { StudyCompanion } from "@/app/(app)/hub/DashboardArt";

export type StudySplashCategory =
  | "listening"
  | "reading"
  | "vocab"
  | "practice"
  | "writing"
  | "hub"
  | "generic";

export const STUDY_ENCOURAGEMENTS: Record<StudySplashCategory, readonly string[]> = {
  listening: [
    "Cắm tai nghe lên nào! Mỗi ngày một bài, tai sẽ nhạy lên thấy rõ đó!",
    "Nghe quen rồi sẽ thấy dễ ợt thôi — mình cùng bắt đầu nhé!",
    "Chậm mà chắc, từng câu nghe hôm nay là điểm cộng ngày mai!",
    "Đừng ngại nghe lại nha, càng nghe nhiều càng bắt từ khóa siêu nhanh!",
  ],
  reading: [
    "Đọc thêm một đoạn hôm nay, điểm TOEIC ngày mai lại tăng vèo vèo!",
    "Cứ bình tĩnh lướt từ khóa nhé, mình ở ngay đây cổ vũ bạn!",
    "Từng câu một thôi, bạn đang đi rất đúng hướng rồi đó!",
  ],
  vocab: [
    "Mỗi từ mới là thêm một mảnh ghép cho mục tiêu TOEIC của bạn!",
    "Ôn vài phút mỗi ngày nhớ lâu gấp bội — cố lên nào!",
    "Từ vựng tích tiểu thành đại, hôm nay mình nạp thêm vài từ xinh nhé!",
  ],
  practice: [
    "Hít thở sâu, giữ nhịp đều nhé — phòng thi thử đã sẵn sàng rồi!",
    "Mỗi đề luyện là một bước gần hơn tới tấm bằng mơ ước!",
    "Bình tĩnh và tự tin nha, mọi nỗ lực của bạn đều được ghi nhận!",
  ],
  writing: [
    "Viết vài dòng mỗi ngày, câu chữ sẽ tự nhiên trôi chảy hơn hẳn!",
    "Đừng sợ sai nhé, mỗi lần sửa bài là một lần lên tay rõ rệt!",
  ],
  hub: [
    "Chào mừng quay lại! Hôm nay mình cùng giữ vững chuỗi học nhé!",
    "Rất vui thấy bạn trở lại — bắt đầu nhẹ nhàng một bài nhỏ nào!",
  ],
  generic: [
    "Học đều đặn mỗi ngày, kết quả xịn sẽ tự tìm đến bạn!",
    "Một chút mỗi ngày, tiến bộ lớn từng tuần — cố lên nhé!",
    "Bạn đang làm rất tốt rồi, cùng tiến thêm một bước nhỏ nào!",
  ],
};

const DEFAULT_TITLES: Record<StudySplashCategory, string> = {
  listening: "Đang mở góc Luyện Nghe...",
  reading: "Đang mở góc Luyện Đọc...",
  vocab: "Đang mở kho Từ Vựng...",
  practice: "Đang chuẩn bị Phòng Luyện Đề...",
  writing: "Đang mở góc Luyện Viết...",
  hub: "Đang về Trang Chủ học tập...",
  generic: "Đang chuẩn bị bài học cho bạn...",
};

export function categoryFromPathname(pathname: string): StudySplashCategory {
  if (pathname.startsWith("/listen")) return "listening";
  if (pathname.startsWith("/read")) return "reading";
  if (pathname.startsWith("/vocab")) return "vocab";
  if (pathname.startsWith("/practice")) return "practice";
  if (pathname.startsWith("/ai/writing") || pathname.startsWith("/writing")) return "writing";
  if (pathname.startsWith("/hub")) return "hub";
  return "generic";
}

export function pickEncouragement(category: StudySplashCategory, seed = 0): string {
  const list = STUDY_ENCOURAGEMENTS[category] ?? STUDY_ENCOURAGEMENTS.generic;
  const index = Math.abs(seed) % list.length;
  return list[index];
}

export function CuteMascotBanner({
  category = "generic",
  title,
  quote,
  className = "",
}: {
  category?: StudySplashCategory;
  title?: string;
  quote?: string;
  className?: string;
}) {
  const heading = title ?? DEFAULT_TITLES[category];
  const message = quote ?? pickEncouragement(category, 0);

  return (
    <div
      aria-hidden="true"
      className={`cute-mascot-banner my-5 flex items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-3.5 shadow-sm ${className}`}
    >
      <div className="cute-mascot-avatar relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-sky-200/80 bg-sky-50/90 p-1.5 dark:border-sky-800/50 dark:bg-sky-950/50">
        <div className="mascot-float h-full w-full">
          <StudyCompanion />
        </div>
        <span className="mascot-sparkle -right-1 -top-1">✦</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-primary-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            {heading}
          </span>
        </div>
        <p className="mt-1.5 text-sm font-semibold leading-snug text-ink2">
          “{message}”
        </p>
      </div>
    </div>
  );
}
