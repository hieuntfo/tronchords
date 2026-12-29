# TRÒN Chords (tron.vn)

Hợp âm cho mọi bài hát: thả file nhạc, thu micro hoặc mở YouTube là có hợp âm theo từng phách; chuyển tông, capo, tự cuộn, sơ đồ bấm guitar, ukulele, piano; lên dây, máy nhịp, nhạc lý; Kho bài và đóng góp có duyệt.

- `public/` — trang tĩnh, Vercel tự đăng khi nhánh `main` thay đổi. `public/index.html` là bản dựng, đừng sửa tay.
- `public/kho/` — Kho mở: hơn 10.000 bản hợp âm quốc tế (ChoCo, CC BY 4.0), tải theo từng chủ đề khi người dùng mở. Ghi công ở `public/kho/CREDITS.txt` và cuối trang Kho mở. Đừng bỏ phần ghi công.
- `src/` — mã nguồn: `engine.js` (nhận hợp âm từ âm thanh), `theory.js` (nhạc lý), `lyrics.js` (lời trong file, LRC), `db.js` (đọc bảng Google Sheets), `cloud.js` (đăng nhập Google, Facebook qua Supabase), `config.js`, `app.js`, `index.html`, `style.css`.
- `supabase/migrations/` — bảng đóng góp, bảng bài đã duyệt, quyền và giới hạn. Supabase tự chạy khi nối với kho GitHub, hoặc dán vào SQL Editor.
- `tools/choco-import.js` — dựng lại Kho mở từ bản sao ChoCo: `node tools/choco-import.js /duong/dan/choco`.
- `data/db-snapshot.json` — bản chụp bảng TronChords database, nhúng vào trang cho khung xem của Claude.
- `test/` — kiểm thử bằng Playwright (`python3 test/<tên>.py`) và Node (`node test/db-test.js`, `node test/eval.js`).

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
