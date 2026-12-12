# EnglishGo · Kiểm thử trải nghiệm học ngày 12/12/2026

**Kết luận** — Có thể học từng kỹ năng trên máy tính. Chưa nên coi bản này đã sẵn sàng cho một buổi học trọn vẹn trên điện thoại hoặc dùng để thi thử có tính giờ. Lỗi làm gián đoạn rõ nhất là bấm chuyển câu trong lúc ôn sai lại thoát sang Đề thi.

Kiểm tra trên [web đang chạy](https://www.dautoiec.tech/hub) bằng Chrome có đăng nhập, giao diện tối, cửa sổ rộng 1536 px và mô phỏng 390 × 844. Kiểm tra thêm vùng chạm của bài ôn nghe ở 768 × 1024. Mã nguồn đối chiếu ở `c2101e37`. Chưa xác minh mã bản triển khai trùng hoàn toàn với bản này.

## Những việc người học làm được

| Hoạt động | Kết quả quan sát trên web |
| --- | --- |
| Học tiếp Part 5 | Đã làm 17/30. Bấm Tiếp tục học mở đúng câu 18. Lùi về câu 17 thấy lựa chọn cũ, lời giải, bản dịch, nghĩa từng lựa chọn và từ vựng. |
| Luyện nghe Part 1 | Ảnh tải được, audio 24,84 giây phát và tạm dừng được. Đổi 1× sang 1,25×. Duyệt được 6 câu đã làm. Nút cuối bài mở đúng 2 câu sai và ẩn đáp án. |
| Ngữ pháp | Thư viện có 15 chủ đề với 1.843 câu. Học tiếp mục Danh từ đã làm 1 câu đưa đến câu 2/287. |
| Từ vựng | Bắt đầu phiên ôn 50 thẻ, lật thẻ đầu thấy nghĩa và ví dụ song ngữ. Chưa đánh dấu mức nhớ để thay đổi lịch ôn. |
| Viết câu theo tranh | Ảnh và gợi ý tải được. Nhập 13 từ vào ô trống, chờ báo đã lưu, tải lại và so khớp nguyên câu. Đã xóa câu thử và tải lại để xác nhận ô trống. |
| Đề thi | Mở được lịch sử, kết quả cũ, đáp án và lời giải từng bước. Có sai lệch thời lượng và phân loại câu ở phần dưới. |
| Nghe chép video | Thư viện báo 48 bài. Mở được bài 36 đoạn, trình phát nhúng, ô điền và các mức che. Chưa xác nhận video phát, tự dừng đúng mốc và lưu hết bài. |

## Lỗi cần xử lý trước

P0 chặn thao tác chính hoặc có nguy cơ nộp bài ngoài ý muốn. P1 gây sai luồng học hoặc làm người học hiểu sai trạng thái. P2 ảnh hưởng độ rõ ràng và chất lượng phản hồi. Các đường dẫn mã dưới đây tính từ `web/src`.

### P0 · 01 · Ôn sai trên điện thoại bị thanh điều hướng che

- **Web thật.** Từ Ôn hôm nay mở bài nghe có 2 câu sai hoặc bài đọc có 14 câu sai. Ở 390 × 844, giữa nút Bài trước là liên kết Từ vựng, giữa nút Bài tiếp là Đề thi, giữa Ghi chú là Trang chủ. Đã bấm Bài tiếp trong bài nghe và bị đưa đến `/practice`. Ở 768 × 1024 thanh điều hướng vẫn phủ các nút bài nghe. Đối chứng ở bài Đọc thông thường, cả ba nút nhận đúng điểm chạm.
- **Nguyên nhân.** `components/AppShell.tsx` dòng 111–115 bỏ sót `/review/practice` trong nhóm màn hình làm bài. Thanh dưới của ứng dụng ở dòng 263–285 và chân trang của `ListenPracticeClient.tsx` dòng 595, `ReadPracticeClient.tsx` dòng 421 cùng chiếm đáy màn hình.
- **Sửa và nghiệm thu.** Đưa trang ôn vào cùng bố cục làm bài, giữ đường về Ôn hôm nay. Thử hai kỹ năng ở 360, 390, 768 và 1024 px. Bấm bằng tay vào giữa nút phải chuyển từ 1 sang 2 trong cùng phiên, quay lại được và mở được ghi chú.

### P0 · 02 · Máy chạy nhanh có thể tự nộp đề sớm

- **Mô phỏng cục bộ.** Máy chủ còn 590 giây, giao diện khởi tạo đúng 09:50. Khi đồng hồ thiết bị nhanh 600 giây, sau 1,2 giây đã có một yêu cầu nộp bài gửi tới hàm giả lập. Với đồng hồ khớp máy chủ, kết quả là 0 yêu cầu. Không có bài thi thật nào được nộp trong phép thử này.
- **Nguyên nhân.** `app/(app)/practice/session/[testId]/PracticeSessionClient.tsx` dòng 51–53 tính thời gian đầu theo máy chủ, dòng 279–306 lại lấy hạn máy chủ trừ giờ tuyệt đối trên thiết bị.
- **Sửa và nghiệm thu.** Dùng thời lượng còn lại do máy chủ cấp làm mốc đếm, đo thời gian trôi bằng đồng hồ đơn điệu, đồng bộ lại khi quay về tab. Để máy chủ xác nhận hết giờ. Thử lệch ±10 phút, đổi giờ giữa lượt, ẩn tab, tải lại và mở nháp hết hạn. Chỉ gửi một lần khi hết hạn thật.

### P1 · 03 · Nút Ôn câu sai đưa người học tới phiên có sẵn đáp án

- **Web thật và mô phỏng.** Nghe → Part 1 → Ôn câu sai ở đầu trang mở 1/6 với lựa chọn và đáp án cũ. Các câu 2–5 đều đã đúng. Cuối bài, nút cùng tên mở đúng 1/2, chưa lộ đáp án. Ca mô phỏng Part 5 cũng tái hiện lỗi liên kết.
- **Nguyên nhân.** `app/(app)/listen/_components/ListeningHero.tsx` dòng 35 đổi nhãn theo trạng thái nhưng luôn dùng `practiceHref`. Hàm này ở `listening-view-model.ts` dòng 52–54 luôn mở chế độ thường cho cả Nghe và Đọc. Lựa chọn đã ghi nhận bị khóa trong chế độ này.
- **Sửa và nghiệm thu.** Dùng chung đường dẫn ôn sai của cuối bài, giữ đúng kỹ năng, Part và mã đề. Tách rõ Xem lại cả bài và Làm lại câu sai. Với 6 câu, sai 2, mọi nút ôn sai phải mở cùng 2 câu và chưa hiển thị đáp án. Sau khi trả lời đúng và lưu thành công, danh sách giảm tương ứng.

### P1 · 04 · Giấy nháp che Từ vựng và Đề thi

- **Web thật.** Ở 390 × 844, trang Đề thi và trang Ngữ pháp có nút nổi che hai mục cuối. Kiểm tra phần tử nhận chạm ở tâm hai mục trên trang Đề thi đều trả về Giấy nháp.
- **Nguyên nhân.** `components/ScratchPaper.tsx` dòng 167 đặt nút nổi cách đáy 1rem cộng vùng an toàn, lớp 55. Thanh điều hướng ở `components/AppShell.tsx` dòng 265 nằm ở lớp 40.
- **Sửa và nghiệm thu.** Khi có thanh dưới, chừa đúng chiều cao của thanh và vùng an toàn hoặc gắn Giấy nháp vào thanh công cụ. Kiểm tra cả năm mục khi cuộn, khi thu nhỏ giấy nháp và khi xoay ngang.

### P1 · 05 · Đề từng Part bị bỏ sót khi tìm bài làm dở

- **Web thật.** Trang chủ gợi ý tiếp tục đề Part 1, thời lượng 4 phút. Đề thi → Đang làm dở chỉ hiện Trang tiếp, không có thẻ bài hoặc thông báo. Tìm kiếm và lọc hiện chỉ xét 10 đề của trang đang xem.
- **Đối chứng cục bộ.** Cùng một đề, bộ lọc tìm thấy nháp thi đầy đủ nhưng bỏ sót nháp Part 1 được ghi bằng hàm lưu của dự án. Chưa có bằng chứng nháp đã mất.
- **Nguyên nhân.** `lib/services/dashboard.ts` dòng 71–99 đọc nháp gần nhất trên máy chủ. `app/(app)/practice/PracticeTestLauncher.tsx` dòng 54–92 chỉ tìm trên thiết bị và dò sai tiền tố so với `lib/practice-draft-storage.ts` dòng 1–3. Nút Làm tiếp còn mở mặc định chế độ thi đầy đủ ở dòng 276. Trạng thái trống trong `app/(app)/practice/page.tsx` xét dữ liệu trước khi lọc.
- **Sửa và nghiệm thu.** Hợp nhất danh sách nháp theo người dùng và phiên, giữ đúng Part, thời lượng, câu đang làm. Lọc toàn danh mục hoặc ghi rõ phạm vi. Có trạng thái trống và Xóa bộ lọc. Kiểm tra nháp chỉ có trên máy chủ, nháp cục bộ, nhiều Part cùng đề, nháp hết hạn và đăng nhập lại trên máy khác.

### P1 · 06 · Chưa đồng bộ đã báo lưu xong hoặc gỡ câu sai

- **Mô phỏng cục bộ trên Part 1 và Part 5.** Tắt mạng giả lập, trả lời câu cuối. Trạng thái báo “1 câu đang chờ lưu” nhưng hộp hoàn thành lại báo “Tiến độ đã được ghi nhận”. Trong phiên ôn sai trả lời đúng, thông báo nói đã gỡ câu mặc dù chưa gửi yêu cầu. Đây là thông báo mâu thuẫn, chưa có bằng chứng mất dữ liệu.
- **Nguyên nhân.** `app/(app)/listen/practice/ListenPracticeClient.tsx` dòng 101–111 và 568–578, `app/(app)/read/practice/ReadPracticeClient.tsx` dòng 86–96 và 409–418 chỉ xét đáp án trên màn hình và vị trí cuối bài.
- **Sửa và nghiệm thu.** Tách đã trả lời, chờ đồng bộ và máy chủ đã xác nhận. Cho xem giải thích cuối bài trước khi mở tổng kết. Thử mất mạng ở câu cuối, tải lại, kết nối lại, kiểm tra đúng một lần ghi và một lần cộng điểm.

### P1 · 07 · Số từ cần ôn chưa rõ phạm vi

- **Web thật.** Trang chủ hiển thị 30 từ cả sau khi tải mới. Kho từ đang chọn Crack Vol 1 báo 45. Ôn hôm nay ghi tổng 50 và mở phiên 50 thẻ. Không thể kết luận 50 là tổng thật của tài khoản.
- **Nguyên nhân.** `lib/services/dashboard.ts` dòng 117 dùng số lưu trong hồ sơ. `app/(app)/vocab/VocabLearnTabClient.tsx` dòng 126–134 cộng theo nhóm đang chọn. `app/(app)/vocab/review/page.tsx` dòng 12 giới hạn phiên ở 50. `ReviewTodayClient.tsx` dòng 66–67 gọi độ dài phiên là tổng.
- **Sửa và nghiệm thu.** Dùng cùng phép đếm toàn tài khoản ở trang chủ và trang ôn. Ghi rõ phạm vi từng bộ. Nếu có 63 từ, hãy hiện “63 từ đến hạn · 50 từ trong lượt này” và cho ôn tiếp 13 từ. Thử thêm các mốc 0, 1, 49, 50, 51 và khi qua ngày.

### P2 · 08 · Kết quả đề dễ làm người học hiểu sai

- **Web thật.** Cùng một lượt Part 5, Lịch sử ghi 18 phút 0 giây (hết giờ), Kết quả ghi 31.660 phút 52 giây đã làm. 30 câu bỏ trống đồng thời được liệt kê là 30 câu sai. Câu cần phân biệt giới từ và liên từ lại gắn mã nội bộ `part-5-noun-determiner` dù người học bỏ trống.
- **Nguyên nhân.** `app/(app)/practice/history/page.tsx` dòng 98–105 giới hạn theo thời lượng. `app/(app)/practice/review/[attemptId]/page.tsx` dòng 93 hiển thị thời gian thô, dòng 26–27 gộp bỏ trống vào sai. `lib/services/practice.ts` dòng 436 tính từ lúc mở tới lúc nộp, dòng 1324–1334 suy đoán lỗi theo từ xuất hiện trong câu.
- **Sửa và nghiệm thu.** Dùng chung định dạng thời lượng, tách thời điểm nộp trễ khỏi phút làm bài. Phân biệt đúng, chọn sai và bỏ trống để tổng bằng số câu. Chỉ kết luận điểm yếu khi có đủ dữ liệu. Dùng tên chủ điểm bằng tiếng Việt và ẩn mã nội bộ.

## Đề xuất cho một buổi học liền mạch

1. Trên trang chủ, thay số hiệu đề dài bằng tên bộ đề, Part, câu đã làm và tình trạng thời gian. Nút chính nên dẫn đến việc có thể thực hiện ngay. Không đưa nháp quá hạn lên đầu như một bài còn thời gian.
2. Làm cho lộ trình và mục tiêu hôm nay khớp nhau. Chặng đầu gợi ý 15 từ, 1 bài nghe và 10 câu ngữ pháp. Mục tiêu đang hiển thị lại gồm 20 từ, 30 câu nghe, 30 câu đọc, 40 câu đề và 2 video. Cho phép dùng kế hoạch gợi ý hoặc mục tiêu riêng. Phân biệt phần bắt buộc và tùy chọn.
3. Rút ngắn đường từ chọn kỹ năng đến làm bài. Nhãn “12 chủ điểm” đang dẫn tới 15 chủ đề, riêng Danh từ có 287 câu. Nên dẫn thẳng vào một lượt 5–10 câu có mục tiêu cụ thể, cho phép mở toàn bộ thư viện khi muốn.
4. Khi kết thúc, hiển thị đúng, sai, bỏ trống, trạng thái đồng bộ và hành động tiếp theo. Giữ nút xem lời giải câu cuối. Trên màn hình thấp, ưu tiên ảnh, audio, đáp án và một thanh chuyển câu.

## Kiểm chứng và giới hạn

- Bộ Vitest sẵn có đạt 1.119 ca, bỏ qua 10 ca có điều kiện về nguồn trực tiếp và gói dữ liệu. TypeScript và ESLint trên các phần đã kiểm tra đều đạt. Có cảnh báo React `act(...)` trong một số ca sẵn có.
- Bộ đối chứng riêng gồm 10 ca, đạt 2 và không đạt 8. Hai ca đạt là nháp thi đầy đủ và giờ thiết bị khớp máy chủ. Tám ca không đạt ứng với các mục 02, 03, 05, 06. Chạy từ thư mục `web` bằng `npx vitest run --config tests/audit/vitest.config.ts`. Bộ này dùng dữ liệu giả, không ghi lên hệ thống thật, không chạy kèm `npm test`. Trong môi trường kiểm tra, Vitest chạy bằng luồng và bỏ bước dò ổ mạng Windows do lệnh dò bị chặn.
- Ghi nhận một lỗi React #418 khi truy cập luồng Đọc. Chưa cô lập được thành phần và điều kiện tái hiện. Có hai lần mất phản hồi khi điều khiển Chrome. Chưa đủ căn cứ quy hai lần này cho website.
- Không nộp đề, chấm AI, gửi đáp án mới hoặc đặt lại tiến độ trên tài khoản thật. Chưa kiểm chứng trọn vòng lưu lên máy chủ, đăng nhập lại trên thiết bị khác, tự động cập nhật điểm và chuỗi học, độ chính xác của toàn bộ đề, bản sáng hay Safari trên iPhone/iPad thật.
- Trước khi phát hành, dùng tài khoản thử hoàn thành một bài có câu sai, tải lại, ôn đến đúng, kiểm tra câu biến mất khỏi danh sách, số liệu cập nhật đúng một lần và đổi thiết bị vẫn thấy tiến độ. Làm tương tự với nháp từng Part, phiên ôn từ thứ hai và bài viết được chấm. Chạy lại cả bộ kiểm thử thường và bộ đối chứng.
