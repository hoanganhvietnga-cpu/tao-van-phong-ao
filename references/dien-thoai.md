# Dùng trên iPhone

Đường đi: iPhone → trạm trên máy chủ riêng (HTTPS) → máy Mac tự gọi ra lấy yêu cầu. Mac không mở cổng nào. Trạm không lưu nội dung, nhưng nội dung có đi qua trạm và không mã hoá đầu cuối, nên trạm phải đặt trên máy chủ của chính công ty.

Cần có: một máy chủ Linux có Node 20, nginx, và một tên miền trỏ về đó. Làm trên máy chủ thật là việc phải được chủ máy đồng ý trước.

## Dựng trạm
1. Mở văn phòng trên Mac một lần để máy tạo khoá ở `du-lieu/dien-thoai/`.
2. Chép thư mục `tram-vps/` cùng `du-lieu/dien-thoai/khoa-cong.pem` lên máy chủ, để chung một thư mục. **Không chép `khoa-rieng.pem`.**
3. Chạy `tram.js` bằng một tài khoản riêng, không phải root, dạng dịch vụ tự bật lại, với `PORT=3470` và `GOC=https://<tên miền>`. Trạm chỉ nghe 127.0.0.1.
4. nginx nhận HTTPS (Let's Encrypt) rồi chuyển vào `127.0.0.1:3470`; đặt `proxy_set_header X-Real-IP $remote_addr;`, `proxy_read_timeout 60s;`, `client_max_body_size 8m;`.
5. Trên Mac tạo `du-lieu/dien-thoai/tram.json`: `{"url":"https://<tên miền>"}`.
6. Mở `https://<tên miền>/song`: thấy `"mac":true` là đã nối.

## Ghép iPhone
1. Safari mở tên miền → Chia sẻ → Thêm vào Màn hình chính, rồi mở từ biểu tượng.
2. Trên Mac: Thiết lập → Dùng trên điện thoại → Lấy mã ghép. Mã 8 ký tự, dùng một lần, hết hạn sau 10 phút, nhập sai 5 lần thì huỷ.
3. Mất điện thoại: huỷ ghép ngay ở cùng chỗ trên Mac.

## Lưu ý đã gặp
- Trên điện thoại chỉ giao việc, nhắn thêm, duyệt, dừng, xem văn phòng. Lời dặn CEO, đăng nhập và ghép máy chỉ làm trên Mac.
- `cau-noi.js` phải gửi bằng `http/https` của Node, không đổi sang `fetch`: `fetch` gộp chung một đường làm câu trả lời kẹt 25 giây.
- Đổi tên miền thì phải đổi `GOC`, `tram.json` và ghép lại iPhone.
