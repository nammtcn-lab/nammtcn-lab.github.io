# Nguyên tắc SADCU

File này ghi những gì Nam đã chốt cho SADCU. Luồng mới đọc file này trước khi sửa code, không dựa vào lịch sử chat cũ. Nam chốt thêm điều gì thì ghi tiếp vào đây.

## Cách làm việc

- Mỗi lệnh hoặc tính năng một luồng. Merge xong là đóng luồng.
- Trả lời bằng tiếng Việt, xưng Nam, mình, ae mình; người đọc là ae.
- Làm chậm mà chắc. Nam bảo sẽ gửi file thì chờ file, không tự bịa.
- Nam chụp món nào trong file thư viện thì chỉ lấy đúng món đó.
- Mỗi việc là một nhánh mới từ `origin/main`, rồi mở PR. Nam tự merge. Không force-push.
- Mỗi lần sửa phải tăng số cache: `?v=N` trong `index.html` và `sw.js`, cùng `sadcu-vN` trong `sw.js`.
- Tự kiểm thử trước khi báo Nam:
  - `node --input-type=module --check < file.js`
  - Chạy Playwright (Chromium có sẵn), dùng `window.__sadcu` (doc, setTool, view, redraw…) để đặt hình và đổi toạ độ.
- Bản xem thử nằm ở artifact `6vTEcfQoUBr499UhKAxakw`. Mỗi lần sửa thì cập nhật các file đã đổi lên đó.

## Code

- JS thuần (ES module), vẽ bằng Canvas 2D, đơn vị là mm.
- `js/app.js`: các lệnh. Mỗi lệnh là một hàm `xxxTool()` trả về `{ prompt, down, move, up, number, draw, cancel }`.
- `js/hinh.js`: hình học (offset, khoảng cách, giao…).
- `js/thu-vien.js`: đồ vẽ bằng code (cửa, cửa sổ…).
- `js/thu-vien-cad.js`: đồ lấy nguyên nét từ file CAD. Mỗi món có dạng `{k, n, cat, w, d, p}`.
- Nét chi tiết của block (`m:1`) vẽ theo layer `NET-MANH`.

## Thao tác chung

- Ba thiết bị (điện thoại, iPad, máy tính) phải dùng được như nhau, không làm riêng cho một máy.
- Chạm chỗ trống khi đang trong lệnh (dim…) thì thoát về lệnh chọn.
- Bắt điểm gồm đầu mút, trung điểm, tâm, giao, vuông góc, gần nhất. Lệnh nào cần khoảng cách thì cho bắt điểm, khỏi phải gõ số (copy, offset…).
- Kéo chọn từ phải sang trái: chạm vào vật là chọn, không cần bao kín (kể cả chữ, dim, block).
- Kéo chọn từ trái sang phải: phải bao kín mới chọn.

## Từng lệnh

- **Dim:**
  - Chạm hai điểm để đo.
  - Hoặc chạm hay kéo từ một cạnh ra thì đo hết cạnh đó.
  - Đo nối tiếp được. Chạm chỗ trống là kết thúc.
  - Trên máy tính: chuột phải, Space hoặc Esc là kết thúc lệnh (kể cả khi đang gõ số dở). Đang trong lệnh thì chuột phải không bật menu của trình duyệt.
- **Sửa block (kiểu BEDIT/REFEDIT):**
  - Kích đúp chuột hoặc chạm đúp tay/bút vào block là vào sửa block. Trên thanh dưới cũng có nút "Sửa block". Cote và ký hiệu có chữ thì kích đúp vẫn là sửa chữ.
  - Nét của block rã ra ngay tại chỗ, phần còn lại của bản vẽ mờ đi, không chạm được. Co kéo, vẽ thêm, xoá bớt bằng các lệnh thường, hoàn tác được từng bước.
  - Thanh nổi trên cùng có "Huỷ" và "Lưu". Lưu xong cả lần sửa là một bước hoàn tác.
  - Block của Nam (Của tôi): mọi bản trong bản vẽ cập nhật theo, thư viện cũng cập nhật.
  - Block thư viện có sẵn: lưu thành block mới "<tên> (sửa)" vào Của tôi, chỉ các bản cùng cỡ với bản đang sửa đổi theo. Block gốc trong thư viện giữ nguyên.
  - Cửa sửa xong thành block thường, không tự khoét tường nữa.
  - Đang sửa block thì không mở file, bản mới, lưu DXF, xuất ảnh, tạo block. Phải Lưu hoặc Huỷ trước.
- **Offset:**
  - Kéo tay thì làm tròn 5 ly. Bắt điểm thì lấy đúng khoảng tới điểm đó. Gõ số cũng được.
  - Hình kín: chạm cạnh để chỉ offset các cạnh đã chọn.
  - Hình kín còn có nút "Ra ngoài" và "Vào trong".
- **Cọ lăn sơn (bôi thuộc tính):**
  - Nút nằm cạnh nút hatch khi chọn một hình.
  - Chép layer, màu, kiểu nét, độ dày. Hai hình đều kín thì chép cả hatch.
- **Nhộng tỷ lệ:**
  - Trên điện thoại mặc định dựng dọc.
  - Giữ lâu vào 3 chấm để đổi ngang hoặc dọc.
  - Cài đặt có các lựa chọn Tự động, Dọc, Ngang, Ẩn.

## Thư viện

- Dãy nhóm kéo hoặc lăn chuột để lướt. Ô đồ nhỏ, tên ngắn.
- **Cửa 1 cánh, cửa 2 cánh:**
  - Khuôn 50, hèm 10, không có nẹp ngoài.
  - Cánh chỉ là một hình chữ nhật, có tay nắm gạt.
  - Cung mở nét đứt.
- **Cửa sổ:**
  - Lỗ tường là một hình chữ nhật.
  - Hai đầu có hai khung chữ nhật 40×80, nối với nhau bằng 2 nét xanh.
  - Không thêm nét khác vì in ra sẽ rối.
- Đặt cửa vào tường thì tự khoét tường. Cửa sổ đứng tự do (không nằm trong tường) thì xoay được.
- **Đồ lấy từ file CAD:**
  - Chỉ lấy mặt bằng, xoay cho lưng ghế, đầu giường quay lên trên.
  - Giữ nguyên nét gốc.
  - Đặt tên ngắn, không trùng khoá (`k`) với món đã có.
