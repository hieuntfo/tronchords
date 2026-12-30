# TRÒN Chords (tron.vn)

Hợp âm cho mọi bài hát: thả file nhạc, thu micro hoặc mở YouTube là có hợp âm theo từng phách; chuyển tông, capo, tự cuộn, sơ đồ bấm guitar, ukulele, piano; lên dây, máy nhịp, nhạc lý; Kho bài và đóng góp có duyệt.

- `public/` — trang tĩnh, Vercel tự đăng khi nhánh `main` thay đổi. `public/index.html` là bản dựng, đừng sửa tay.
- `public/kho/` — Kho mở: hơn 10.000 bản hợp âm quốc tế (ChoCo, CC BY 4.0), tải theo từng chủ đề khi người dùng mở. Ghi công ở `public/kho/CREDITS.txt` và cuối trang Kho mở. Đừng bỏ phần ghi công.
- `src/` — mã nguồn: `engine.js` (nhận hợp âm từ âm thanh), `theory.js` (nhạc lý), `lyrics.js` (lời trong file, LRC), `db.js` (đọc bảng Google Sheets), `cloud.js` (đăng nhập Google, Facebook qua Supabase), `config.js`, `app.js`, `index.html`, `style.css`.
- `supabase/migrations/` — bảng đóng góp, bảng bài đã duyệt, quyền và giới hạn. Supabase tự chạy khi nối với kho GitHub, hoặc dán vào SQL Editor.
- `tools/choco-import.js` — dựng lại Kho mở từ bản sao ChoCo: `node tools/choco-import.js /duong/dan/choco`.
- `data/db-snapshot.json` — bản chụp bảng TronChords database, nhúng vào trang cho khung xem của Claude.
- `test/` — kiểm thử bằng Playwright (`python3 test/<tên>.py`) và Node (`node test/db-test.js`, `node test/eval.js`, `node test/lyricsync-test.js`). `test/autosync.py` chạy trọn luồng nhạc + lời trong Chrome, cần một bài JamendoLyrics trên máy.

## Tự khớp lời (nhạc + lời → hợp âm trên từng chữ)
Người dùng dán lời rồi đưa nhạc vào (file, link YouTube, micro). Mọi thứ chạy trong trình duyệt, trong `public/sync-worker.js`:
1. `src/voice.js` — mạng nhỏ của TRÒN (67 nghìn tham số, `public/models/voice.json`) tìm chỗ có giọng hát và chỗ bắt đầu mỗi chữ, 50 khung một giây.
2. `src/whisper.js` + `src/wsync.js` — Whisper tiny nhiều ngôn ngữ (ONNX 8-bit, `public/models/whisper-tiny/`, chạy bằng ONNX Runtime Web trong `public/vendor/ort/`). Bài cắt thành cửa sổ 30 giây, mỗi 15 giây một cửa sổ; mỗi cửa sổ được ép đọc phần lời có thể nằm trong đó, cross-attention cho biết chữ nào ở đâu, xác suất từng token cho biết chữ đó có thật được hát ở đây không.
3. Nghe thứ tự hát (`TronWSync.listen` + `TronLyricSync.structure`): Whisper chép lời tự do trong các cửa sổ 30 giây bắt đầu ngay trước chỗ có giọng hát; mỗi câu nghe được so với các dòng lời (theo âm tiết, bỏ dấu thanh vì mô hình nhỏ hay nghe sai thanh), rồi một lượt quy hoạch động đi theo lời: câu kế tiếp miễn phí, câu không nghe thấy tốn ít, quay lại câu trước (hát lặp) tốn nhiều. Bài hát lặp đoạn hay hát khác thứ tự so với lời dán thì lời được viết lại đúng thứ tự hát. Lời ghi `(x2)`, `Lặp lại ĐK` thì được viết ra ngay khi dán (`expandRepeats`).
4. `src/lyricsync.js` — một lượt quy hoạch động cho cả bài: mỗi chữ dài theo số âm tiết (tiếng Việt: mỗi chữ một âm tiết), nằm trên chỗ có giọng hát, ở nơi Whisper nghe thấy nó. Rồi mỗi hợp âm đặt lên chữ đang hát. Khi phát, chữ đang hát sáng dần (karaoke).

Bài "Thứ 3" (tiếng Việt, 3:29): lời dán ghi đoạn tiền điệp khúc cuối một lần nhưng ca sĩ hát hai lần; bước nghe tìm ra và mọi câu sau đó vào đúng chỗ (trước đây điệp khúc cuối bị kéo dài lệch 14 giây). Trọn luồng trong Chrome khoảng 90 giây.

Hợp âm: cách giải mã trong `engine.js` được chọn lại trên 79 bài thu thật, xem `tools/chords/README.md` (trùng với bộ nhận hợp âm tham chiếu: nốt gốc 61% → 77%).

Đo trên JamendoLyrics MultiLang (79 bài tiếng Anh, Pháp, Đức, Tây Ban Nha có mốc từng chữ): chỉnh trên 59 bài, chấm trên 20 bài chưa dùng tới. Đầu câu lệch ≤ 0,5 giây: 77%, ≤ 1 giây: 84%; hợp âm đúng chữ hoặc lệch một chữ: 87,5% (với mạng giọng hát đang dùng) (cách khớp cũ chỉ dùng năng lượng: 3%, 4%, 5%). Tiếng Việt chưa có bộ đo.
Mạng giọng hát được huấn luyện lại chỉ trên 22 bài có giấy phép CC cho phép dùng thương mại (BY, BY-SA, BY-ND); ghi công ở `public/models/NOTICE.txt`. Công cụ huấn luyện, đo: `tools/lyricsync/` (cần bản sao JamendoLyrics, không có trong kho).

## Dựng
```
python3 build.py        # ghép src/ thành public/index.html
```

## Dữ liệu
- **Kho TRÒN**: bảng Google Sheets "TronChords database", tab đầu "Bài hát". Trên tron.vn trang đọc bản xuất bản CSV trực tiếp; ô Hợp âm nhận ChordPro hoặc kiểu hợp âm trên lời.
- **Kho mở**: ChoCo, chỉ hợp âm, không lời.
- **Đóng góp**: người dùng đăng nhập Google hoặc Facebook rồi gửi; quản trị duyệt trong trang (Kho bài › Duyệt đóng góp). Bài duyệt nằm ở bảng `tron_songs` và đè lên bài cùng id trong Kho.
- Không chép dữ liệu từ site hợp âm khác (hopamchuan…): bài người dùng đăng ở đó thuộc tác giả và người soạn, không phải nguồn mở.

## Bản quyền và gỡ bài
- Khi gửi bài, người đóng góp chọn loại quyền của lời: chỉ hợp âm, tác giả tự đăng, được phép, dân ca hoặc tác giả đã mất trên 50 năm, hoặc bài có bản quyền đăng để tập đàn (`rights`: chords, own, permit, folk, ugc). Loại quyền hiện ở trang bài và hàng chờ duyệt.
- `ugcLyrics` trong `src/config.js`: `true` nhận lời của bài có bản quyền theo kiểu cộng đồng đăng, gỡ khi có yêu cầu (như các site hợp âm khác); `false` chỉ nhận dòng hợp âm cho bài có bản quyền. Hỏi luật sư trước khi mở công khai, nhất là khi bài qua bước duyệt của TRÒN.
- Mỗi bài trong Kho có nút **Báo vi phạm bản quyền** (không cần tài khoản), lưu ở bảng `tron_reports`. Quản trị xử lý ở Kho bài › Duyệt › Báo vi phạm: ẩn bài hoặc bác bỏ, rồi phản hồi người gửi trong 24 giờ.
- Ẩn bài dùng bảng `tron_hidden` (áp cho cả bài trong bảng Google Sheets và Kho mở), hiện lại được ở tab Bài đã gỡ.
- `contactEmail` trong `src/config.js`: email nhận yêu cầu gỡ bài khi trang chưa nối Supabase.
- Tên và liên hệ trong `tron_reports` là dữ liệu cá nhân: chỉ dùng để xử lý yêu cầu, xoá định kỳ yêu cầu đã xong (câu lệnh mẫu ở cuối migration `20261229150000_ban_quyen.sql`).

## Đăng nhập (giống Sân Nhà)
1. Tạo project Supabase, chạy `supabase/migrations/`.
2. Authentication › Providers: bật Google (Client ID của Google Cloud, thêm `https://tron.vn` vào Authorized JavaScript origins) và Facebook (App ID, App Secret của Meta for Developers).
3. Authentication › URL Configuration: Site URL `https://tron.vn`, thêm `https://tron.vn/**` vào Redirect URLs.
4. Điền `src/config.js` (URL project, publishable key, Google Client ID), dựng lại, đẩy lên.
5. Cấp quyền quản trị: dòng cuối của file migration.

Không đưa secret key hay service_role key vào kho. Publishable key và Google Client ID được phép công khai.

## Tên miền
Vercel › Project › Settings › Domains: thêm `tron.vn` và `www.tron.vn`. Ở P.A Việt Nam: bản ghi A `@` → `76.76.21.21`, CNAME `www` → `cname.vercel-dns.com` (làm theo đúng giá trị Vercel hiện ra).
