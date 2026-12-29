# Tuỳ biến văn phòng

Sửa `cau-hinh.json` xong thì tắt rồi mở lại văn phòng (chỉ khi không có việc đang chạy), sau đó chạy lại `kiem-tra.mjs`.

## Phòng và nhân viên
`workspaces[0].departments[]`: mỗi phòng có `name` và `staff[]`. Mỗi nhân viên:
- `id`: chữ thường không dấu, không trùng ai.
- `title`, `level` (Nhân viên, Chuyên viên, Trợ lý), `description` (một câu, CEO đọc câu này để chia việc).
- `keywords`: từ khoá gợi ý.
- `prompt`: vai trò, cách làm, điều không được làm.
- Hoặc thay `id` và `prompt` bằng `"agent": "<tên>"` để dùng agent có sẵn ở `~/.claude/agents/<tên>.md`.

Cảnh 3D tự xếp phòng theo danh sách. Hình trên màn hình phòng chọn theo tên phòng: có chữ "tài chính/kế toán", "marketing", "nhân sự", "sale", "pháp", "công nghệ", "vận hành"; tên khác dùng hình chung. Nên giữ tối đa 8 phòng, mỗi phòng 1 đến 4 người, rồi mở xem lại cho khỏi chật.

Phòng có người thật làm (cửa hàng, kho) thì đừng tạo nhân viên AI; ghi vào `about` để CEO biết mà đưa lên mục "Cần anh quyết".

## Bối cảnh và lời dặn
- `about`: công ty làm gì, điều CEO luôn phải biết. Không ghi mật khẩu, số tài khoản, thông tin khách.
- `kienThuc`: chỗ CEO tìm tài liệu nội bộ, viết thành câu, ví dụ "quy trình ở thư mục ~/Tai-lieu/quy-trinh".
- `ceoRules`: lời dặn thường trực, sửa được ngay trong app.

## Quyền đọc Gmail, Drive, Sheets, Lịch
Mặc định **chưa cấp**. Hỏi người dùng rồi mới thêm vào `workspaces[0].allowedTools`, chỉ công cụ đọc, ví dụ:
`mcp__claude_ai_Google_Drive__search_files`, `mcp__claude_ai_Google_Drive__read_file_content`, `mcp__claude_ai_Google_Sheets__get_values`, `mcp__claude_ai_Gmail__search_threads`, `mcp__claude_ai_Gmail__get_thread`, `mcp__claude_ai_Google_Calendar__list_events`.

Khi đã cho đọc thư hoặc tài liệu nội bộ thì **bỏ `WebFetch` và `WebSearch` khỏi không gian đó**, chỉ giữ cho đúng nhân viên cần tra mạng (`allowedTools` riêng của người đó). Lý do: thư lạ có thể gài lời xúi nhân viên mang dữ liệu ra ngoài qua đường mạng.

## Sửa giao diện
- Ngay trong app: giao việc có chữ "sửa trên app". Nhân viên nộp bản sửa, bấm "Duyệt và lắp"; không ưng thì "Hoàn tác". Chỉ hai phần sửa được cách này: cảnh 3D (`canh-3d.html`) và màu sắc, bố cục (`kieu-dang.css`).
- Màn hình hỏng: mở `http://127.0.0.1:<cổng>/khoi-phuc`.
- Phần khác (`giao-dien.html`, `server.js`): sửa bằng phiên Claude, sao lưu trước, thử trên bản chép.
- Không bỏ khung cách ly của cảnh 3D (`sandbox allow-scripts`, CSP). Đó là ranh giới an toàn cho bản sửa do nhân viên AI viết.
