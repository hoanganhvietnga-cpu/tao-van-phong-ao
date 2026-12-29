---
name: tao-van-phong-ao
description: Dựng "văn phòng ảo" trên máy Mac – app 3D để giao việc cho CEO Claude, CEO tự chia cho các phòng ban AI, soát rồi nộp báo cáo chờ duyệt; dùng được trên iPhone. Dùng khi anh nhắn "tạo văn phòng ảo", "dựng văn phòng online", "làm văn phòng AI cho công ty …", hoặc cần thêm phòng ban, nhân viên, nối điện thoại cho văn phòng dựng từ skill này.
---

# Tạo văn phòng ảo

Trả lời tiếng Việt, dùng lời thường, không từ chuyên ngành. Người dùng chỉ cần trả lời vài câu hỏi, mọi bước cài do Claude làm.

**Chỉ chạy trên máy Mac** (macOS 13 trở lên, Node 20 trở lên, đã có Claude Code). Trên Windows: dừng, nói rõ là chưa hỗ trợ.

## Luật cứng
1. Không ghi đè văn phòng đã có trên máy: không cài vào thư mục đó, không sửa, không tắt.
2. Nhân viên AI **chỉ đọc**. Không bỏ danh sách cấm (`disallowedTools`) và không thêm quyền ghi, gửi, chạy lệnh. Đặc biệt không cấp `Bash(sqlite3 …)`: lệnh này vẫn ghi được tệp và chạy được lệnh khác dù có `-readonly`.
3. App chỉ mở trong máy (127.0.0.1). Dùng trên điện thoại thì đi qua trạm riêng, xem `references/dien-thoai.md`. Không mở cổng ra Internet.
4. Không gõ, đọc hay chép mật khẩu. Đăng nhập Claude là bước người dùng tự bấm.
5. Không đưa `du-lieu/`, `*.pem` lên GitHub, Drive hay tin nhắn. Trong đó có khoá riêng và nội dung công việc.

## Các bước
### 1. Hỏi (gộp một lần, có sẵn gợi ý)
- Tên công ty và tên ngắn 1 đến 5 chữ (hiện trên biển và biểu tượng).
- Công ty làm gì, vài câu (để CEO hiểu bối cảnh).
- Các phòng ban. Mặc định 7 phòng: Ban điều hành, Tài chính – Kế toán, Marketing, Sale Admin, Hành chính – Nhân sự, Pháp chế, Công nghệ.
- Thư mục tài liệu nhân viên cần đọc (bỏ trống cũng được) và màu chủ đạo.

### 2. Cài
```bash
node <thư mục skill>/scripts/cai-dat.mjs --ten "Công ty Mẫu" --ngan MAU --thu-muc ~/Van-phong-ao --cong 4747 --mau 0c5230 --gioi-thieu "Bán cà phê, 3 cửa hàng"
```
Thêm `--du-an <thư mục>` nếu có thư mục tài liệu. Máy đã có văn phòng khác thì chọn cổng khác, ví dụ 4757 (cổng bận thì bộ cài tự dừng).

### 3. Chỉnh phòng ban
Sửa `cau-hinh.json` trong thư mục vừa dựng theo câu trả lời ở bước 1. Cách ghi: `references/tuy-bien.md`.

### 4. Kiểm tra (bắt buộc)
```bash
node <thư mục skill>/scripts/kiem-tra.mjs ~/Van-phong-ao
```
Phải ra "TẤT CẢ ĐẠT". Bước này chạy bản thử, không gọi Claude thật nên **chưa** chứng minh nhân viên làm được việc.

### 5. Mở và làm thử việc thật
1. Người dùng bấm đúp `Đăng nhập máy chạy.command` một lần, tự bấm cho phép.
2. Bấm đúp `Khởi động văn phòng.app`. Nhờ người dùng tự mở: mở từ phiên Claude thì máy chạy có thể không dùng được đăng nhập.
3. Giao một việc nhỏ, ví dụ "Tóm tắt 3 việc nên làm đầu tuần". Thấy báo cáo ở "Chờ duyệt" mới coi là xong.

### 6. Báo lại
Nói rõ: thư mục ở đâu, mở bằng gì, bước nào đã thử thật, bước nào chưa.

## Trong bộ này
| Chỗ | Là gì |
|---|---|
| `mau/` | Mã app đã bỏ hết dữ liệu công ty; ô `@@…@@` do bộ cài điền |
| `scripts/cai-dat.mjs` | Dựng văn phòng mới, đóng app Mac, vẽ biểu tượng |
| `scripts/kiem-tra.mjs` | Thử tự động 10 điểm |
| `scripts/dong-goi.py` | Lấy bản app mới nhất đưa lại vào `mau/` (người bảo trì dùng) |
| `references/tuy-bien.md` | Thêm phòng, nhân viên, quyền, màu, cách sửa giao diện |
| `references/dien-thoai.md` | Dùng trên iPhone |

## Hạn chế đã biết
- Lời lẽ trong app cố định kiểu "anh – em", tiếng Việt.
- Mac phải bật và không ngủ thì việc mới chạy.
- Giao diện năm mới 2027 tự hết ngày 01/03/2027; tắt sớm trong Thiết lập.
- Mỗi việc dùng lượt của tài khoản Claude đang đăng nhập.
