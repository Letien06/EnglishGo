# EnglishGo — Báo cáo Tái kiểm thử & Ổn định trải nghiệm học Phase 2 (12/12/2026)

- **Repository**: `https://github.com/Letien06/EnglishGo` (branch `main`)
- **Production URL**: `https://www.dautoiec.tech/`
- **Commit sửa lỗi Phase 1**: `4941f622`
- **Commit sửa lỗi Phase 2**: `ec9e3eca`
- **Deployment Production**: `https://englishwebapp-cqsjxrgrg-letien06s-projects.vercel.app` (`Ready`, Production)
- **Báo cáo QA ban đầu**: `docs/englishgo-learning-audit-2026-12-12.md`

---

## 1. Nguyên nhân gốc & Cách sửa (P0-09 → P2-13)

### P0-09 — Mở nháp hết hạn khiến bài thi tự nộp ngoài ý muốn
- **Nguyên nhân gốc**:
  1. `PracticeSessionClient.tsx` khởi tạo `initialMs = Math.max(0, expiresAtMillis - serverNowMillis) = 0` cho nháp đã hết hạn; `setInterval(syncClock, 1000)` chạy ngay sau 1 giây thấy `next <= 0` và gọi `submitRef.current("timeout")`, tự động nộp bài mà người học chưa xác nhận.
  2. `practice/page.tsx` và `PracticeTestLauncher.tsx` chưa phân loại trạng thái `ACTIVE` / `EXPIRED` theo `serverNowMillis >= startedAtMillis + durationMinutes * 60_000`.
  3. `/hub` (`DashboardClient.tsx`) được cache 60 giây (`revalidate: 60`), chưa đính kèm `expiresAtMillis` + `serverNowMillis` để chặn hiển thị nháp hết hạn làm CTA chính.
- **Cách sửa**:
  - Tạo helper dùng chung `web/src/lib/practice-draft-status.ts` (`getPracticeDraftStatus`, `remainingPracticeMillis`, `practiceDraftExpiresAt`, `formatRemainingShort`) chuẩn hóa trạng thái `ACTIVE` / `EXPIRED` theo thời gian máy chủ.
  - Cập nhật `PracticeSessionClient.tsx`: tính `initiallyExpired = session.expiresAtMillis > 0 && session.serverNowMillis >= session.expiresAtMillis`. Khi đã hết hạn, không chạy bộ đếm timeout auto-submit, không tự xóa/reset nháp, hiển thị màn hình *"Bài thi này đã hết thời gian làm bài."* kèm 3 lựa chọn rõ ràng: **Làm lại từ đầu**, **Nộp bản nháp cũ để xem đáp án**, **Quay lại danh sách đề**. Phiên đang hoạt động (`!initiallyExpired`) vẫn giữ nguyên đếm ngược đơn điệu bằng `performance.now()` và tự nộp đúng 1 lần khi hết giờ thật.
  - Cập nhật `dashboard-model.ts`, `dashboard.ts`, `DashboardClient.tsx` truyền `expiresAtMillis` và `serverNowMillis` để không bao giờ ưu tiên nháp quá hạn lên CTA chính của `/hub`.

### P1-10 — Reload trang ôn sai (`/review/practice`) mất đúng Part (Part 2, 3, 4, 6, 7)
- **Nguyên nhân gốc**:
  1. `ListenPracticeClient.tsx` và `ReadPracticeClient.tsx` ghi URL bằng `url.searchParams.set("part", partId)` (ví dụ `part=part6`), trong khi `review/practice/page.tsx` đọc `Number(params.part)` → `Number("part6") === NaN` nên fallback về Part 1 hoặc Part 5.
  2. Khi `session.testId` chưa có trên object session, `updatePracticeUrl` còn xóa mất `testId` khỏi query string.
- **Cách sửa**:
  - Tạo helper dùng chung `web/src/lib/practice-part-param.ts`: `parsePracticePartParam(raw, skill)` hỗ trợ cả dạng số chuẩn (`6`) và dạng cũ (`part6`), giới hạn đúng phạm vi Listening (`1–4`) và Reading (`5–7`); `formatPracticePartParam(partNum, pathname)` ghi dạng số chuẩn trên `/review/practice` và giữ nguyên `part${N}` ở chế độ luyện thường.
  - Cập nhật `review/practice/page.tsx`, `ListenPracticeClient.tsx`, `ReadPracticeClient.tsx` để bảo toàn đầy đủ `skill`, `part`, `testId`, `level`, `run`, `mode`, `assist`, `q` khi chuyển câu và reload.

### P1-11 — Nhiều bản nháp cùng đề bị ẩn
- **Nguyên nhân gốc**: `practice/page.tsx` và `PracticeTestLauncher.tsx` lưu bản nháp theo khóa `testId` (`Record<number, PracticeDraftSummary>`), chỉ giữ lại 1 nháp mới nhất và bỏ qua các phiên Part/Full Test khác cùng đề.
- **Cách sửa**:
  - Quản lý, hợp nhất và khử trùng bản nháp theo **`sessionKey`** (kết hợp cả `localStorage` đúng `ownerUid === userUid` và `practiceDrafts` trên Firestore).
  - Hiển thị đầy đủ tất cả các phiên nháp của từng đề trong thẻ bài (`Part 1`, `Part 5`, `Full Test`...), phân biệt rõ trạng thái `ACTIVE` (`Đã làm X/Y câu · Còn MM:SS` + nút **Làm tiếp**) và `EXPIRED` (`Đã hết thời gian · X/Y câu` + nút **Làm lại**).
  - Cô lập hoàn toàn giữa các tài khoản khác nhau và giữ trạng thái bộ lọc rỗng + nút **Xóa bộ lọc**.

### P1-12 — Tổng từ cần ôn không đồng nhất khi truy vấn đếm lỗi
- **Nguyên nhân gốc**:
  1. Khi Firestore count aggregation lỗi, `dashboard.ts` fallback về số cũ `profile.vocabDueWords`, còn `vocab.ts` dùng số lượng từ truy vấn giới hạn (`limit 100`) làm tổng tài khoản.
  2. Bản ghi cũ thiếu `status` hoặc từ đã bị xóa vẫn nằm trong tổng count khiến tổng báo > 0 dù danh sách ôn thực tế rỗng.
- **Cách sửa**:
  - Thêm `getDueVocabCountResult(uid)` trong `web/src/lib/services/vocab.ts` tách rõ 3 trạng thái `ok | error | unsupported`.
  - Trong `getReviewSession`: nếu quét trọn danh sách dưới `queryLimit` thì dùng số thực sau khi lọc `status !== "NEW"` và `wordsByIds`; nếu bị cắt bởi `queryLimit` và count aggregation lỗi thì trả `totalDueWords: null` (tuyệt đối không gán `limit = 100` làm tổng tài khoản).
  - Trong `dashboard.ts`: khi `status === "error"`, tuyệt đối không lấy `profile.vocabDueWords` cũ làm số hiện tại.
  - Trong `vocab/review/page.tsx` và `ReviewTodayClient.tsx`: hiển thị trạng thái trung thực *"Đã tải 50 từ cho lượt ôn này. Tổng số từ đang được cập nhật."* khi `totalDueWords === null`, và hiển thị thông báo lỗi (không báo *"chưa có từ đến hạn"*) khi `loadError === true`.

### P2-13 — Thống kê backend vẫn tính câu bỏ trống thành câu sai
- **Nguyên nhân gốc**: `practice.ts` gắn `weakTag` cho cả câu bỏ trống và truyền toàn bộ `answerDocs` vào `recordContentQualityAttempt`; `content-quality.ts` tính `wrong = attempts - correct`, biến 30 câu bỏ trống thành 30 câu sai và tăng giả `riskScore`.
- **Cách sửa**:
  - Cập nhật `web/src/lib/services/content-quality.ts` phân tách rõ 3 trạng thái `CORRECT`, `INCORRECT`, `UNANSWERED`; lưu `unanswered` thành chỉ số riêng trên cả `contentQualitySummary` và `contentQuestionQuality`, không cộng câu bỏ trống vào `attempts`, `wrong`, `accuracy` hay `riskScore`, không ghi đè `weakTag` từ câu bỏ trống.
  - Cập nhật `web/src/lib/services/practice.ts`: để `weakTag: ""` với câu bỏ trống và truyền cờ `unanswered` + `status` sang `recordContentQualityAttempt`. Điểm TOEIC vẫn giữ nguyên (câu bỏ trống không được cộng điểm).

---

## 2. Danh sách file đã thay đổi / bổ sung

- **Helper mới**:
  - `web/src/lib/practice-draft-status.ts`
  - `web/src/lib/practice-part-param.ts`
- **Frontend & Backend sửa lỗi**:
  - `web/src/app/(app)/practice/session/[testId]/PracticeSessionClient.tsx`
  - `web/src/app/(app)/practice/PracticeTestLauncher.tsx`
  - `web/src/app/(app)/practice/page.tsx`
  - `web/src/app/(app)/review/practice/page.tsx`
  - `web/src/app/(app)/listen/practice/ListenPracticeClient.tsx`
  - `web/src/app/(app)/read/practice/ReadPracticeClient.tsx`
  - `web/src/app/(app)/hub/DashboardClient.tsx`
  - `web/src/app/(app)/vocab/review/page.tsx`
  - `web/src/app/(app)/vocab/review/ReviewTodayClient.tsx`
  - `web/src/lib/dashboard-model.ts`
  - `web/src/lib/services/dashboard.ts`
  - `web/src/lib/services/vocab.ts`
  - `web/src/lib/services/practice.ts`
  - `web/src/lib/services/content-quality.ts`
  - `web/src/types/vocab.ts`
- **Tài liệu & Bộ kiểm thử audit/hồi quy**:
  - `docs/englishgo-learning-audit-2026-12-12.md`
  - `docs/englishgo-learning-reverification-phase-2.md`
  - `web/tests/audit/vitest.config.ts`
  - `web/tests/audit/learning-flow.test.tsx`
  - `web/tests/audit/phase2-regression.test.tsx`
  - `web/tests/audit/phase2-backend.test.ts`

---

## 3. Kết quả kiểm thử tự động (Trước và Sau sửa lỗi)

- **Trước khi sửa (TDD baseline cho Phase 2)**:
  - `tests/audit`: `11 PASS` (10 test Phase 1 + 1 test active timeout), **`12 FAIL`** (tái hiện đầy đủ P0-09, P1-10 × 7 Part, P1-11, P1-12, P2-13 × 2).
- **Sau khi sửa (`ec9e3eca`)**:
  - `npx vitest run --config tests/audit/vitest.config.ts`: **27 PASS / 0 FAIL / 0 SKIP** (3/3 file test).
  - `npx vitest run --pool=threads`: **1.119 PASS / 0 FAIL / 10 SKIP** (164/164 file chạy, 1 file live test skip có điều kiện).
  - `npx tsc --noEmit`: **PASS** (`0` lỗi).
  - `npm run lint`: **PASS** (`0` lỗi, `0` cảnh báo).
  - `npm run build`: **PASS** (93/93 trang tĩnh + toàn bộ route động biên dịch sạch).

---

## 4. Kết quả kiểm thử trình duyệt thực tế trên Production (`https://www.dautoiec.tech/`)

Kiểm thử không phá hủy (không nộp đề thật, không sửa đáp án/điểm/chuỗi học) trên phiên đăng nhập thật ở 3 kích thước màn hình: Desktop `1536×900`, Tablet `768×1024`, Mobile `390×844` (host-verified origin `https://www.dautoiec.tech`):

- **Toàn bộ 10 tuyến đường × 3 viewport (30/30 lượt)**: HTTP `200`, `0px` tràn ngang (`scrollWidth <= innerWidth`), `0` lỗi JavaScript console, `0` lỗi HTTP `5xx`.
- **P1-04 (Giấy nháp trên mobile `390×844`)**: Nút nổi `Giấy nháp` ở `y=730.4..768.0`, thanh dưới `Từ vựng`/`Đề thi` ở `y=792.2..840.0` → khoảng hở **`24,19px`**, không che khuất, bấm mở đúng trang.
- **P0-01 & P1-10 (`/review/practice` trên mobile `390×844` & tablet `768×1024`)**: Các nút `Ghi chú`, `Bài trước`, `Bài tiếp` không bị che; bấm `Bài tiếp` chuyển `#1/9 → #2/9` với `part=1`, reload giữ nguyên `Part 1 · q=1`, bấm `Bài trước` và `Ghi chú` hoạt động đúng.
- **P0-09 & P1-11 (`/practice` → `Đang làm dở`)**:
  - `Test 1 (TOEIC Vol 1)`: hiển thị `Nháp đã hết hạn` · `Part 1 · Đã hết thời gian · 0/6 câu` + nút `Làm lại`.
  - `Test 1 (TOEIC Vol 2)`: hiển thị đồng thời **2 bản nháp** (`Part 5 · Đã hết thời gian · 1/30 câu` và `Full Test · Đã hết thời gian · 0/200 câu`) trong cùng 1 thẻ đề.
  - Bộ lọc rỗng hiện thông báo + nút `Xóa bộ lọc`; bấm `Làm lại` không phát sinh bất kỳ POST `/submit` nào.
- **P1-07 & P1-12 (`/hub` vs `/vocab/review`)**: Cả hai hiển thị khớp **`240` từ đến hạn** (`50 từ / 240 đến hạn` ở lượt hiện tại).
- **P2-08 (`/practice/review/[attemptId]`)**: Thời gian giới hạn chuẩn (`18 phút 0 giây (hết giờ)`), tách rõ `0 chọn sai · 30 bỏ trống`, `0` mã nội bộ `part-5-*`.

### Ghi nhận ngoài phạm vi / Cần kiểm chứng thêm
- Trên `/review/practice` (Part 1 nghe), một số file audio nguồn ngoài trên `odlnhfaygiotcyehuysw.supabase.co` bị trình duyệt chặn (`net::ERR_BLOCKED_BY_ORB`) và ứng dụng hiển thị fallback `"Không tải được âm thanh"` (thuộc cấu hình CORS/media nguồn Supabase cũ, không phải lỗi logic Phase 2).
- Tài khoản production kiểm thử hiện chỉ có các nháp đã hết hạn (không có nháp đang còn hạn song song), nên trường hợp nháp `ACTIVE` + `EXPIRED` song song cùng 1 đề và đồng bộ khi mất mạng/kết nối lại được xác minh bằng unit/regression test (mock) và chưa ghi đè dữ liệu trên tài khoản thật.
- Chưa kiểm thử vật lý trên Safari iPhone/iPad thật hoặc nộp đề thật để xác nhận toàn vòng ghi Firestore trên production (tuân thủ nguyên tắc không làm thay đổi dữ liệu tài khoản thật).

---

## 5. Git & Triển khai

- **Branch**: `main`
- **Commit sửa lỗi Phase 2**: `ec9e3eca`
- **Push status**: Đã push thành công lên `origin/main` (`4941f622..ec9e3eca`)
- **Deployment status**: Vercel Production `englishwebapp-cqsjxrgrg` — **`Ready`** (`https://www.dautoiec.tech/`)
