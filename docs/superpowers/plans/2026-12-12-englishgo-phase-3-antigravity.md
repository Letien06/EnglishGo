# EnglishGo Phase 3 — Kế hoạch sửa lỗi và nghiệm thu cho Antigravity

**Phạm vi ngày 12/12/2026** gồm 7 mục từ P0-14 đến P2-20. Hai mục P0 cần kiểm chứng trước khi mở thi thử cho người học thật.

> **Chỉ dẫn cho Antigravity**
> Đọc hết tài liệu, đối chiếu với HEAD hiện tại rồi trực tiếp sửa từng mục theo thứ tự dưới đây. Mỗi mục cần có ca tái hiện, bản sửa và bằng chứng chạy lại. Nếu HEAD đã sửa một lỗi, hãy bổ sung kiểm thử còn thiếu và ghi rõ kết quả. Không tự đánh dấu hoàn thành dựa trên tài liệu này.

**Mục tiêu** là giữ nguyên bài làm, đáp án và thời gian còn lại qua các thao tác làm lại, tải lại, chuyển tab và mất mạng. Khi học viên quay lại, web phải mở đúng phiên, câu hỏi và chế độ đã chọn.

**Kiến trúc** dùng máy chủ để xác nhận quyền sở hữu và vòng đời phiên thi. Client hiển thị thời gian từ mốc máy chủ và đồng hồ đơn điệu. Trang chủ, danh sách đề và màn hình làm bài phải cùng hiểu một phiên đã hết hạn như nhau.

**Công nghệ** gồm Next.js App Router, React, TypeScript, Firebase Admin Firestore, Vitest, Testing Library và Chrome.

**Tài liệu đối chiếu**

- [Mã nguồn Phase 2 tại ec9e3eca](https://github.com/Letien06/EnglishGo/commit/ec9e3eca70fb76073dda3fc99d264aa64c149397)
- [Báo cáo Phase 2 tại f7c32570](https://github.com/Letien06/EnglishGo/blob/f7c32570/docs/englishgo-learning-reverification-phase-2.md)
- `docs/englishgo-learning-audit-2026-12-12.md` và `web/tests/audit/` trong repo.
- [EnglishGo production](https://www.dautoiec.tech/). Các số dòng dưới đây tham chiếu `ec9e3eca`. Nếu code đã dịch chuyển, tìm theo tên hàm.

## 1. Phạm vi và nguyên tắc

| Ưu tiên | Mã | Vấn đề | Bằng chứng trước khi sửa |
|---|---|---|---|
| 1 | P0-14 | Tải lại URL làm lại có thể xóa phiên mới | Rủi ro qua code, cần tái hiện cục bộ |
| 2 | P0-15 | Phím tắt có thể sửa nháp đã hết hạn | Thấy đường ghi trong code, cần test component |
| 3 | P1-16 | Điền từ và Lật từ mất chế độ sau F5 | Đã tái hiện trên Chrome production |
| 4 | P1-17 | CTA và thời gian nháp có thể bị cũ | Thấy CTA mâu thuẫn trên production, cần kiểm chứng nguyên nhân cache |
| 5 | P1-18 | Bỏ sót từ hợp lệ sau các bản ghi lỗi | Đã đối chiếu code và mô phỏng độc lập |
| 6 | P2-19 | Ghi đồng thời làm mất số liệu thống kê | Rủi ro qua code, cần Firestore Emulator |
| 7 | P2-20 | React #418 khi vào Nghe | Đã ghi nhận trên Chrome production, chưa chốt nguyên nhân |

- [x] Kiểm tra `git status --short --branch` và `git log -5 --oneline`. Giữ nguyên phần việc của người khác. Không checkout đè hoặc reset về commit cũ.
- [x] Chạy bộ test nền trước khi sửa. Báo cáo trước ghi 27 audit PASS, 1.119 PASS và 10 SKIP ở bộ chính. Đây là số đối chiếu. Lần QA tiếp theo bị chặn trước khi chạy lệnh trên Windows, nên cần đo lại độc lập.
- [x] Dùng tài khoản thử nghiệm, dữ liệu giả hoặc emulator cho mọi thao tác ghi. Kiểm tra đúng project thử nghiệm trước khi chạy. Chặn kết nối đến Firestore production trong test.
- [x] Trên tài khoản thật, chỉ xem dữ liệu có sẵn và điều hướng an toàn. Không bắt đầu, reset hoặc nộp đề, không chọn đáp án, chấm AI, thay đổi lịch ôn, XP hay chuỗi. Web có thể tự tính chuỗi khi đủ thời gian online. Nếu có nguy cơ chạm mốc, chuyển sang môi trường thử nghiệm.
- [x] Giữ nguyên giao diện, dark/light mode, cách quy đổi điểm TOEIC và dữ liệu cũ. Không thêm tính năng ngoài phạm vi, không tắt test hoặc hạ tiêu chí để lấy PASS.

### Quy trình áp dụng cho từng mục

1. Viết test thất bại trên phiên bản hiện tại hoặc ghi bằng chứng nếu không tái hiện được.
2. Sửa đúng nguyên nhân, chạy lại test mục đó rồi chạy test liên quan. Chỉ đánh dấu mục đã đạt khi có kết quả thực tế.
3. Kiểm tra diff, tách thay đổi theo từng lỗi. Nếu được giao commit, chỉ stage file liên quan. Việc push và triển khai tuân theo yêu cầu của chủ dự án.
4. Khi một bước bị chặn, ghi rõ lệnh, lỗi và phần chưa kiểm chứng. Tiếp tục các mục độc lập.

**Quy ước đường dẫn.** Trong các mục 2–8, đường dẫn tính từ `web/`. Các file test `phase3-*.test.ts(x)` là đề xuất tạo mới, được chọn bởi cấu hình `tests/audit/vitest.config.ts`. Các chữ ký hàm đề xuất có thể điều chỉnh theo code hiện tại.

## 2. P0-14 — Chỉ làm lại một lần, giữ nháp sau F5

**Vị trí**

- `src/app/(app)/practice/PracticeTestLauncher.tsx` dòng 221–235, 328, 438–452.
- `src/app/(app)/practice/session/[testId]/PracticeSessionClient.tsx` dòng 373–415.
- `src/app/(app)/practice/session/[testId]/page.tsx` dòng 16–23.
- `src/lib/services/practice.ts` dòng 289–313, đặc biệt thao tác `delete()` ở dòng 299–300.
- `src/lib/practice-draft-storage.ts` dòng 24–32 kiểm tra `startedAtMillis` khi chọn nháp local.

**Vì sao nguy hiểm.** Nút làm lại tạo URL chứa `reset=1`. Nếu trang đọc lại tham số này ở mỗi GET, service xóa nháp rồi tạo phiên mới. Nháp local cũ có mốc bắt đầu khác nên cũng có thể không được khôi phục.

- [x] Tạo `tests/audit/phase3-restart.test.tsx`. Dùng nháp A đã hết hạn, xác nhận làm lại thành phiên B, lưu 10 đáp án của B rồi tải lại hai lần. So sánh `sessionKey`, `startedAtMillis`, `expiresAtMillis`, câu đang làm, đáp án và câu đánh dấu.
- [x] Tách thao tác làm lại khỏi GET. Tìm endpoint POST tương đương trước khi tạo mới. Nếu chưa có, đề xuất `src/app/api/practice/tests/[testId]/restart/route.ts`. GET, prefetch, mở tab mới và URL cũ có `reset=1` không được xóa hay thay thế nháp.
- [x] POST lấy UID từ session đăng nhập, chuẩn hóa cấu hình bằng logic hiện có và kiểm tra phiên dự kiến. Dùng transaction để chỉ thay thế đúng phiên A. Ví dụ đầu vào gồm `mode`, `parts`, `durationMinutes`, `expectedStartedAtMillis` và `requestId`. Tính lại khóa phiên phía server.
- [x] Chặn bấm đúp khi đang xử lý. Với cùng `requestId`, trả lại cùng kết quả. Với tab cũ yêu cầu thay thế A sau khi B đã tồn tại, trả xung đột và cho tải lại trạng thái. Không ghi đè B.
- [x] Chỉ dọn nháp local và hàng đợi thuộc A sau khi máy chủ xác nhận thành công. Nếu POST lỗi hoặc mất mạng, giữ nguyên A và hiện nút thử lại. Sau thành công, `router.replace` đến URL sạch, ví dụ `/practice/session/42?mode=part&parts=5&time=18`.
- [x] Kiểm tra mọi đường vào, kể cả nút làm lại trong danh sách, modal và màn hình hết hạn. Chỉ xóa tham số URL ở client vẫn chưa bảo vệ được GET lặp lại từ tab cũ.

**Nghiệm thu.** Hai lần F5 giữ đủ 10 đáp án, vị trí và thời điểm hết hạn của B. Hai lần nhấn làm lại chỉ tạo một phiên mới. Mất mạng không mất A. Không phát sinh `/submit` khi reset.

## 3. P0-15 — Khóa mọi đường sửa bài đã hết hạn

**Vị trí** trong `src/app/(app)/practice/session/[testId]/PracticeSessionClient.tsx` gồm dòng 67, 164–183, 197, 209–235, 257–260, 281–317, 329–373 và 405–435. Rà thêm `src/lib/services/practice.ts` dòng 320–353, 429–452 và các route lưu, nộp tương ứng.

**Vì sao nguy hiểm.** Màn hình hết hạn được trả về sau khi hook bàn phím đã đăng ký. Các phím A–D gọi `setAnswer`, cập nhật `answersRef` và enqueue lưu. Nút nộp nháp cũ lại lấy dữ liệu từ ref này.

- [x] Tạo `tests/audit/phase3-expired-readonly.test.tsx`. Cho phiên 4 phút bắt đầu ở 100.000 ms, hết hạn ở 340.000 ms. Kiểm tra mở tại 339.999, 340.000 và 350.000 ms.
- [x] Ở màn hình hết hạn, gửi `A/B/C/D`, `1/2/3/4`, `M`, `ArrowLeft/Right`, Space. So sánh payload trước/sau và spy vào queue. Dùng fetch giả để kiểm tra payload khi người dùng chủ động chọn nộp nháp cũ.
- [x] Chặn đăng ký listener bằng guard ngay trong effect. Gỡ listener khi chuyển sang trạng thái khóa. Đặt guard tại hàm đổi đáp án, đánh dấu, chuyển câu và ghi nháp để cả thao tác chuột lẫn bàn phím đều bị khóa.
- [x] Phân biệt mở phiên đã hết hạn với phiên đang làm vừa về 0. Trường hợp thứ hai phải chốt snapshot hợp lệ và tự nộp đúng một lần, kể cả khi timer và `visibilitychange` chạy sát nhau.
- [x] Phía server kiểm tra UID, đúng lượt và thời hạn. Không cho sửa bài đã khóa qua API lưu. Khi nộp nháp cũ, dùng snapshot hợp lệ đã chốt theo quy tắc nghiệp vụ. Không âm thầm bỏ dữ liệu ngoại tuyến chưa đồng bộ hoặc chấp nhận đáp án mới sau hạn. Nếu chưa xác nhận được bản nào hợp lệ, giữ nháp và thông báo rõ.
- [x] Giữ nguyên ba lựa chọn “Làm lại từ đầu”, “Nộp bản nháp cũ để xem đáp án”, “Quay lại danh sách đề”. Nút nộp cần chống bấm lặp.

**Nghiệm thu.** Mở phiên hết hạn 5 giây có 0 tự nộp, 0 ghi do phím tắt, không đổi đáp án. Phiên hợp lệ còn 3 giây sau 3,5 giây chỉ có 1 lần nộp giả lập. Lệch đồng hồ ±600.000 ms với 590 giây còn lại bắt đầu 09:50, sau 1,2 giây là 09:49 và có 0 request nộp.

## 4. P1-16 — Giữ chế độ Điền từ và Lật từ sau khi tải lại

**Vị trí** gồm `src/app/(app)/review/practice/page.tsx` dòng 13–22, `src/app/(app)/listen/practice/ListenPracticeClient.tsx` dòng 68–71, 146–170, 215–228, `src/app/(app)/read/practice/ReadPracticeClient.tsx` dòng 154–170, 209–222 và `src/lib/practice-part-param.ts`.

**Đã tái hiện.** Ở Nghe Part 1, chọn Điền từ, hỗ trợ 50%, bấm Bài tiếp rồi F5. URL giữ `q=1` và `assist=50` nhưng `mode=fill` thành `normal`. Lật từ cũng mất `flip`. Song ngữ giữ đúng `bilingual`. Dòng 21 của page chỉ cho qua `bilingual` và mặc định tất cả giá trị còn lại về `normal`.

- [x] Tạo `tests/audit/phase3-review-reload.test.tsx`. Render page từ query, chuyển câu, lấy URL thật sau thao tác, unmount, dựng lại page từ query mới, kiểm tra nút đang chọn và nội dung. Kiểm tra URL một lần sau click sẽ bỏ sót lỗi này.
- [x] Tận dụng `normalizeMode` nếu đúng ngữ nghĩa. Nếu cần, tách helper thuần dùng chung `parseReviewMode(raw, skill)`. Dùng kiểu `PracticeMode` sẵn có. Quy tắc đề xuất như sau.

```ts
function parseReviewMode(raw: string | undefined, skill: "listening" | "reading") {
  if (raw === "bilingual") return raw
  if (skill === "listening" && (raw === "fill" || raw === "flip")) return raw
  return "normal"
}
```

- [x] Dùng helper ở điểm tạo props cho cả hai client. Khi đổi câu, chỉ cập nhật tham số cần đổi. Rà cả nhánh điều hướng qua cửa sổ câu hỏi mới đang gọi `delete("level")`. Giữ `skill`, `testId`, `level`, `run`, `mode`, `assist` và `q` nếu áp dụng. Đọc cả `part6` và `6`, ghi `part=6` cho trang ôn.
- [x] Kiểm thử Part 1–4 với bốn chế độ Nghe, Part 5–7 với hai chế độ Đọc. Bao phủ F5, mở link trong tab mới và Back/Forward. Thử tham số sai, giá trị `q` âm, thập phân, vượt phạm vi và danh sách vừa giảm sau đồng bộ.

**Nghiệm thu.** Sau reload, giữ đúng đề, Part, câu và chế độ. Câu 2 tương ứng `q=1`. Không hiện lựa chọn cũ hoặc giải thích trước khi người học trả lời. Dùng câu hỏi giả lập cho Part tài khoản thật chưa có.

## 5. P1-17 — Đồng bộ thời gian giữa trang chủ, danh sách đề và phiên thi

**Vị trí** gồm `src/lib/practice-draft-status.ts`, `src/lib/services/dashboard.ts` dòng 74–105, 117–149, `src/app/(app)/hub/DashboardClient.tsx` dòng 163–179, `src/app/(app)/hub/StudyRoadmap.tsx`, `src/app/(app)/practice/page.tsx` dòng 16–68 và `src/app/(app)/practice/PracticeTestLauncher.tsx` dòng 99–109, 153–186, 388–452.

**Quan sát.** Trang chủ từng mời tiếp tục Part 1 trong khi danh sách đề hiện hết hạn. Sau khi tải lại, gợi ý chuyển sang ôn từ. Cần tách nguyên nhân cache khỏi dữ liệu khác phiên. Hiện `serverNowMillis` lấy bên trong cache 60 giây, còn `referenceNowMillis` trong launcher chỉ khởi tạo một lần.

- [x] Tạo `tests/audit/phase3-draft-clock.test.tsx`. Chuẩn bị nháp còn 10 giây, giữ nguyên trang 30 giây. Dùng fake timers điều khiển cả `performance.now()`. Thử cache trả lại cùng dữ liệu sau hạn.
- [x] Giữ cache cho dữ liệu ít đổi. Lấy mốc máy chủ mới bên ngoài cache khi phục vụ request và lọc lại nháp theo `expiresAtMillis`. Nếu nháp đầu hết hạn, chọn phiên còn hạn tiếp theo hoặc CTA học phù hợp.
- [x] Dùng cùng công thức ở Hero, lộ trình và danh sách. Khi nhận dữ liệu mới phải đặt lại cả mốc server và mốc đơn điệu.

```ts
const elapsed = Math.max(0, performance.now() - receivedAtPerf)
const now = serverNowMillis + elapsed
const remaining = Math.max(0, expiresAtMillis - now)
const expired = remaining === 0
```

- [x] Dùng một bộ đếm cho danh sách hoặc hẹn giờ tại hạn gần nhất. Dọn timer khi unmount. Khi quay lại tab hoặc thiết bị vừa ngủ, đồng bộ lại máy chủ. Server xác nhận lại khi mở phiên. Không query Firestore mỗi giây.
- [x] Gộp nháp theo `sessionKey` trong phạm vi UID. Kiểm tra `startedAtMillis` để phân biệt hai lượt cùng khóa. Rà trường hợp local mới hơn do đồng hồ máy lệch, thiếu mốc bắt đầu, nháp đã nộp ở thiết bị khác và tài khoản đổi khi component chưa unmount. Xóa trạng thái hiển thị của UID cũ trước khi render dữ liệu mới.
- [x] Test cùng Test 42 có Part 1, Part 5 và Full Test. Dùng cả nguồn local-only, server-only, bản trùng cùng lượt, hai lượt khác nhau, UID sai. Dữ liệu thiếu hạn chưa xác nhận không được tự cấp 120 phút làm tiếp.

**Nghiệm thu.** Không F5 vẫn chuyển từ “Làm tiếp” sang “Đã hết thời gian” đúng hạn. Không đề xuất nháp hết hạn trên Hero hoặc lộ trình. Ba phiên khác nhau vẫn có đủ ba hàng. Không lộ nháp tài khoản khác. Bộ lọc rỗng có “Xóa bộ lọc”.

## 6. P1-18 — Không để từ hợp lệ bị kẹt sau bản ghi lỗi

**Vị trí** gồm `src/lib/services/vocab.ts` dòng 193–204, 1105–1178, `src/lib/services/dashboard.ts` dòng 129–146, `src/app/(app)/vocab/review/page.tsx` dòng 12–16 và `src/app/(app)/vocab/review/ReviewTodayClient.tsx` dòng 44–48, 89–118.

**Nguyên nhân cần kiểm chứng.** Truy vấn đếm theo ngày đến hạn trong khi danh sách còn lọc trạng thái và nội dung. `dueDocs.slice(0, safeSize)` chạy trước `wordsByIds`. Nếu 50 từ đầu đã bị xóa, từ hợp lệ thứ 51 có thể không xuất hiện.

- [x] Tạo `tests/audit/phase3-due-vocab.test.tsx`. Gọi service thật với lớp Firestore và nguồn từ giả lập. Kiểm tra cả kết quả dashboard, session và component. Chỉ truyền sẵn `totalDueWords=null` cho UI chưa đủ.
- [x] Thống nhất tiêu chí từ có thể ôn, gồm đúng UID, đã đến hạn, trạng thái hợp lệ và có nội dung được phép học. Quy định cách xử lý dữ liệu cũ thiếu status. Dùng cùng mốc `now` trong một lần đọc.
- [x] Duyệt theo trang với thứ tự ổn định `nextReviewAtMillis` và ID tài liệu. Tiến con trỏ theo bản ghi cuối đã quét kể cả khi cả trang không hợp lệ. Đọc nội dung theo lô, loại từ trùng hoặc không tồn tại rồi bù vào cho tới đủ 50 từ hoặc thực sự hết nguồn.
- [x] Giới hạn chi phí đọc và giữ con trỏ khi chưa thể quét hết. Chỉ công bố tổng chính xác khi đủ bằng chứng. Nếu còn dữ liệu chưa xác minh, trả `totalDueWords: null` và cho tiếp tục tải. Không dùng số bản ghi đã quét hoặc số profile cũ làm tổng.
- [x] Khi tổng chưa biết, hiện “Tổng số từ đang được cập nhật.” Khi tải danh sách lỗi, giữ cảnh báo và nút thử lại. Chỉ báo hết từ nếu truy vấn hoàn tất và không còn từ hợp lệ. Giữ nhãn “cần ôn trong nhóm này” tại `/vocab`.

| Dữ liệu thử | Kết quả cần đạt |
|---|---|
| 0, 1, 49, 50, 51, 63, 100, 240, 1.000 từ hợp lệ | Số thẻ bằng min(50, tổng). Tổng và số còn lại đúng nếu biết chắc |
| 51 bản ghi, 50 nội dung đầu đã xóa | Tải được từ thứ 51 |
| 101 bản ghi, 100 bản ghi đầu thiếu điều kiện | Không báo hết từ khi vẫn còn từ 101 |
| 240 từ, count lỗi, profile cũ ghi 30 | Vẫn tải 50 từ. Không lấy 30, 50 hoặc 100 làm tổng |
| 63 từ, count lỗi, đã xác minh đủ 63 nội dung | Có thể hiện 63, lượt này 50, còn 13 |
| Mất mạng hoặc truy vấn danh sách lỗi | Có trạng thái thử lại, không tuyên bố đã ôn hết |

## 7. P2-19 — Không mất lượt thống kê khi ghi đồng thời

**Vị trí** gồm `src/lib/services/content-quality.ts` dòng 77–174, 265–290 và `src/lib/services/practice.ts` dòng 449–474, 566–581.

- [ ] Tạo `tests/audit/phase3-content-quality.test.ts`. Kiểm tra 20 lượt khác nhau cập nhật cùng câu hỏi bằng Firestore Emulator. Dùng một ca 8 đúng, 7 chọn sai, 5 bỏ trống. Gọi lặp lại cùng một lượt để kiểm tra chống ghi trùng. *(Ghi chú: Đã đạt 5/5 trên transactional mock ở `phase3-content-quality.test.ts`; ca Firestore Emulator thật `phase3-content-quality.emulator.test.ts` bị chặn do `firebase-tools 15.28.1` yêu cầu JDK 21+ trong khi máy hiện cài OpenJDK 17.0.14).*
- [x] Thay cách đọc `getAll` rồi ghi giá trị tuyệt đối trong batch bằng transaction cho dữ liệu phụ thuộc giá trị cũ, hoặc tăng nguyên tử các bộ đếm và tính trường dẫn xuất nhất quán. Không ghi đè các chỉ số cũ khi chỉ tăng số bỏ trống.
- [x] Gắn việc ghi nhận với mã lượt nộp ổn định. Nếu chia lô, chống ghi trùng theo lượt và lô, để retry không đếm lại phần đã thành công. Không thực hiện tác vụ ngoài transaction có thể bị lặp khi Firestore retry.
- [x] Kiểm tra tính nhất quán giữa tổng và từng câu. Giữ đúng quy tắc chấm điểm theo toàn bộ câu đề thi. Phân biệt thống kê chất lượng chỉ tính các câu đã trả lời.

| Dữ liệu | Kỳ vọng |
|---|---|
| 30 bỏ trống, dữ liệu mới, 0 báo cáo lỗi | questions=0, wrong=0, unanswered=30, riskScore=0, không tạo weakTag giả |
| 15 đúng, 10 sai, 5 trống | correct=15, wrong=10, unanswered=5, questions=25, tỷ lệ bài thi 15/30 = 50% |
| 20 lượt đồng thời trên một câu | attempts=15, correct=8, wrong=7, unanswered=5 |
| Bỏ trống trên câu đã có lịch sử | Giữ số đúng, sai, chủ điểm và rủi ro trước đó |
| Gửi lại cùng một sự kiện | Không tăng bất kỳ bộ đếm nào lần thứ hai |

## 8. P2-20 — Tìm nguyên nhân React #418 trên trang Nghe

**Điểm điều tra** gồm `src/app/(app)/listen/page.tsx` dòng 20–27, `src/app/(app)/_components/TestDashboardClient.tsx` dòng 25–31, 105–116 và `src/app/(app)/listen/_components/ListeningHero.tsx` dòng 19–44. Chưa xác định component gây lỗi.

- [x] Dùng tab mới, ghi console từ trước khi mở `/listen?part=part1`. Phân biệt lỗi của lần điều hướng hiện tại với log cũ. Thử người dùng khách, người đã đăng nhập, cache lạnh, cache nóng và mạng chậm. *(Đã chạy 5 lần reload liên tiếp trên Chrome production bản `9ca4f149` ở trạng thái đã đăng nhập: 0 lỗi console, 0 lỗi React #418; test SSR+hydrate `phase3-hydration.test.tsx` đạt 3/3 bao phủ cả trạng thái khách, cache nóng và đổi UID).*
- [x] Chạy bản development để lấy component stack của [React #418](https://react.dev/errors/418). So sánh HTML server với lần render client đầu tiên. Kiểm tra `activeLearnerId()`, `progressCache`, trạng thái đăng nhập, định dạng số và dữ liệu phụ thuộc thời gian. Chỉ sửa sau khi tìm ra khác biệt.
- [x] Dùng cùng dữ liệu ban đầu giữa server và client. Đọc trạng thái chỉ có trên trình duyệt sau khi hydrate hoặc dùng server snapshot phù hợp. Nếu chưa biết tiến độ, hiển thị trạng thái đang tải thay vì 0 câu.
- [x] Bổ sung `tests/audit/phase3-hydration.test.tsx` nếu tái hiện bằng render server và hydrate client. Chạy lại trên Chrome với bản build production. Không che lỗi bằng `suppressHydrationWarning` hay tắt SSR toàn trang.

**Nghiệm thu.** Tải mới ít nhất 5 lần ở mỗi trạng thái đăng nhập, không có #418 do ứng dụng, không chớp tiến độ của tài khoản khác, không đổi CTA sai trong lúc tải.

## 9. Chạy kiểm thử và bàn giao

Chạy từ `web/`. Với từng mục, thay tên file trong lệnh đầu bằng test vừa tạo. Đánh dấu ca chỉ chạy với emulator riêng để tránh kết nối nhầm production.

```powershell
npx vitest run --config tests/audit/vitest.config.ts tests/audit/phase3-restart.test.tsx
npx vitest run --config tests/audit/vitest.config.ts
npx vitest run --pool=threads
npx tsc --noEmit
npm run lint
npm run build
```

Nếu Vitest lỗi khi khởi tạo worker dạng fork, thử `--pool=threads` cho bộ audit. Nếu Windows chặn trước khi tạo tiến trình, ghi “CHƯA CHẠY ĐƯỢC”. Không lấy kết quả cũ thay cho lần chạy hiện tại. Không sửa `node_modules` để làm test qua.

### Bộ hồi quy bắt buộc

| Luồng | Thao tác | Dấu hiệu đạt |
|---|---|---|
| Ôn sai Nghe và Đọc | Thử 1536×900, 768×1024, 390×844. Đo `elementFromPoint` tại tâm Bài trước, Bài tiếp, Ghi chú. So sánh nút cha bằng `closest` | Nhận đúng nút. Câu 1 → 2 → F5 → 2, vẫn ở `/review/practice` |
| Hero | Dùng đề đã xong còn 2 câu sai. Thử Part 1 và Part 5 | Mở đúng 2 câu sai, chưa lộ đáp án |
| Giấy nháp | Mobile ở `/practice` và `/read/grammar` | Mở, thu nhỏ, mở lại. Không che Từ vựng và Đề thi |
| Lưu ngoại tuyến | Dữ liệu thử, câu cuối của Nghe/Đọc ở chế độ thường và ôn sai | Hiện chờ đồng bộ, “Thử đồng bộ lại”, “Xem giải thích”. Kết nối lại không ghi trùng |
| Kết quả đề | So sánh bài hết giờ ở Lịch sử và Kết quả | Thời gian cùng giới hạn, đúng + chọn sai + bỏ trống bằng tổng, không lộ mã nội bộ |
| Âm thanh | Mở ít nhất hai câu Nghe có tệp khác nhau và quan sát lỗi tải | Ghi riêng câu lỗi, trạng thái phát và nguồn. Không mặc định quy lỗi cho CORS |

### Điều kiện kết thúc

- [x] Một bảng cho P0-14 đến P2-20, có cột mã lỗi, trạng thái, nguyên nhân, file/dòng sau sửa, test trước/sau và bằng chứng Chrome.
- [x] Phân tách bằng chứng production, local, emulator và nhận định từ code. Ghi rõ phần chưa chạy, test bị skip và nguyên nhân.
- [x] Báo số PASS/FAIL/SKIP của từng lệnh, commit đã kiểm tra và commit đã triển khai nếu xác nhận được. Không coi việc build thành công là bằng chứng production đã cập nhật.
- [x] Kiểm tra `git diff --check`, `git diff --stat` và `git status --short`. Không đưa khóa, dữ liệu học viên, ảnh chứa thông tin riêng tư hoặc file build vào Git.
- [x] Chưa khuyến nghị phát hành chức năng thi thử nếu P0-14 hoặc P0-15 còn lỗi hay chưa chứng minh được bằng test cô lập.

**Bắt đầu với P0-14.** Chứng minh một lần làm lại tạo đúng một phiên mới và hai lần tải lại giữ nguyên bài. Tiếp theo khóa phiên hết hạn ở P0-15 rồi xử lý các mục còn lại theo thứ tự.
