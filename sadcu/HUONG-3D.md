# Hướng 3D của SADCU

Nam chốt ngày 12/12/2026. Đây là tài liệu định hướng, chưa phải việc làm ngay: chỉ bắt đầu khi lộ trình lệnh 2D trong `NGUYEN-TAC-SADCU.md` đã xong. Luồng nào làm phần 3D thì đọc file này trước, Nam chốt thêm gì thì ghi tiếp vào đây.

## Mục tiêu

Vẽ được 3D kiểu SketchUp ngay trên SADCU, nằm chung một chỗ với 2D, hai môi trường tác động qua lại:

- Từ mặt bằng CAD hiện trạng bấm một phát là lên 3D.
- Dựng khối nhanh như bay Trowel của Curic: kéo là thành khối, chạm thẳng vào mặt hay cạnh là sửa, không phải "vào cấp".
- Đồ có quy cách như AutoCabinet (tủ bếp, tủ áo có tham số).
- Có mô hình 3D là có luôn cơ sở ra hồ sơ như 5D Plus: mặt bằng, mặt đứng, mặt cắt, liên kết sống.

## Những gì Nam đã chốt

1. **Màn hình:** một nút chuyển 2D ↔ 3D, xem một bên cho tập trung, không chia đôi. Điện thoại chỉ cần 3D đơn giản (xoay, xem, push/pull cơ bản); iPad và máy tính là chỗ thao tác chính.
2. **Nhìn:** nền 3D màu ghi nhạt cho đỡ chói, có bóng đổ đơn giản như SketchUp (một nguồn sáng mặt trời).
3. **Cái bay (kiểu Curic Trowel):**
   - Chọn polyline kín hoặc rectang, kéo lên là thành **khối** ngay (như component), không vẽ mặt, không bấm Group.
   - Chạm thẳng vào **mặt** của khối rồi kéo là push/pull tiếp, không phải kích đúp vào nhóm rồi mới chọn mặt.
   - Chạm vào **cạnh**: dời cạnh, copy cạnh ra chỗ mới (trên mặt khối hoặc tách ra ngoài).
   - Kéo một **line** lên thành tấm phẳng có nét và mặt.
   - Khối lưu theo tham số (đáy là polyline, cộng cao độ đáy và chiều cao), không lưu thành mớ mặt rời, để sau này ra mặt bằng, mặt cắt cho sạch.
4. **2D lên 3D tự hết theo quy tắc:**
   - Mỗi món 2D có thêm cao độ đáy và chiều cao. Ví dụ cửa sổ bậu 100, vách kính sát đất lên tới trần, tường cao theo tầng. Sửa ngay trên thanh chọn ở mặt bằng.
   - Quy tắc theo loại và theo layer (tường theo `TUONG`, cửa và cửa sổ theo block thư viện, sàn, trần theo layer riêng). Đặt một lần trong cài đặt, bấm một phát là cả bản vẽ lên 3D.
   - Polyline, line ở layer chưa có quy tắc thì vẫn phẳng, dùng bay kéo lên khi cần.
   - Nét thuần 2D (dim, chữ, hatch, nét trang trí) chỉ nằm ở 2D.
5. **Tủ kiểu AutoCabinet:** chi tiết như AutoCabinet để ra bản vẽ đủ: dựng theo từng tấm có độ dày (hông, nóc, đáy, hậu, đợt, cánh, chỉ, tay nắm), mặt cắt thấy rõ ván. **Không** làm file thi công, bảng cắt ván ở đây; đó là công đoạn khác, thư viện gốc làm chuẩn thì sau chuyển sang một phát.
6. **Hồ sơ liên kết sống, hai chiều:**
   - Mặt bằng ↔ 3D: hai chiều trọn vẹn, sửa bên nào bên kia theo.
   - Mặt đứng, mặt cắt ↔ 3D: hai chiều với đồ có tham số (tủ, cửa, cửa sổ, tường). Kéo grip trên mặt đứng thì 3D và mặt bằng đổi theo. Nét vẽ tự do trên mặt đứng thì chỉ nằm trên mặt đứng.
   - Mô hình đổi thì nét mặt đứng, mặt cắt tự vẽ lại. Dim và ghi chú thêm vào vẫn giữ, dim tự đổi số nhờ dim liên kết. Nét sinh ra Rã được thành nét thường khi cần sửa tay.
   - Mặt đứng nội thất từng vách đi trước, rồi mặt cắt, rồi mặt đứng ngoài.
7. **Vật liệu:** màu trơn trước (theo layer hoặc theo món), dữ liệu chừa sẵn chỗ cho vật liệu có vân làm sau.
8. **Ảnh cho AI:** lưu góc camera như scene (tên, khung ảnh 16:9, 4:3, dọc, tiêu cự, giữ đường đứng thẳng). Xuất một bộ ảnh cùng góc: ảnh màu trơn có bóng, ảnh nét (cạnh đen nền trắng), ảnh độ sâu, để đưa sang công cụ AI tạo ảnh và ánh sáng mà giữ đúng hình khối, kích thước.
9. **Đồ 3D từ ngoài vào (Nam chốt 12/12/2026):**
   - Không đọc thẳng file `.skp`, `.max` (định dạng đóng) và không lấy thẳng từ 3D Warehouse (không mở cho app khác).
   - Nhập các định dạng chung bằng kéo thả: glTF/GLB, OBJ, FBX, DAE. Đồ 3D Warehouse thì mở bằng SU rồi xuất DAE hoặc glTF; đồ 3ds Max thì xuất FBX hoặc OBJ.
   - Đồ nhập vào tự quy về mm và thành block luôn, có nét mặt bằng (nhìn từ trên xuống) tự sinh để dùng ở 2D, đúng tinh thần 2D với 3D liên kết.
   - Tự làm nhẹ đồ nặng (giảm mặt, hoặc dùng khối thay thế khi xoay) để iPad vẫn chạy nổi.
   - Thư viện mở có giấy phép rõ ràng: Poly Haven (đồ, vật liệu, HDRI miễn phí), Sketchfab (chỉ đồ được phép tải). Ô tìm đồ ngay trong app làm sau.
   - Xuất ngược ra glTF hoặc DAE để mang sang SU, D5, Enscape render tiếp, không ép ai ở lại trong SADCU.
   - Với hướng ảnh cho AI: khối đúng, kích thước đúng, góc máy đúng quan trọng hơn đồ nhiều chi tiết. Thư viện gốc chỉ cần đủ dáng và đúng quy cách; đồ "đẹp nặng" chỉ nhập khi thật cần.

## Kỹ thuật

- Vẽ 3D bằng three.js (WebGL), nạp riêng khi bấm sang 3D để 2D vẫn nhẹ.
- Một bản vẽ, một dữ liệu chung. 3D là cách xem khác của cùng các món trong `doc`, không phải file riêng rồi chuyển đổi.
- File lưu của SADCU phải giữ được thông tin 3D. DXF vẫn xuất ra 2D như cũ.
- Render đẹp kiểu Enscape thì không làm trên trình duyệt; phần đó giao cho công cụ AI qua bộ ảnh ở mục 8.

## Lộ trình

1. **Móng dữ liệu:** cao độ đáy và chiều cao cho mọi món 2D, quy tắc theo layer và loại block, lưu file có 3D.
2. **Xem 3D:** nút chuyển 2D ↔ 3D, nền ghi nhạt, bóng đổ, xoay, lia, zoom bằng tay, bút, chuột. Tường, cửa, cửa sổ, sàn tự mọc. Lưu góc camera, xuất ảnh trơn.
3. **Nhập, xuất đồ 3D:** kéo thả glTF/GLB, OBJ, FBX, DAE thành block có nét mặt bằng tự sinh, tự làm nhẹ; xuất glTF, DAE sang SU, D5, Enscape.
4. **Cái bay:** kéo polyline, rectang, line thành khối; chạm mặt push/pull; chạm cạnh dời, copy; bắt điểm 3D, gõ số. Phần khó nhất, thử trên iPad nhiều nhất.
5. **Tủ có tham số kiểu AutoCabinet:** tủ bếp trên và dưới, tủ áo, dựng từng tấm; đặt ở 2D hay 3D đều được, kéo grip đổi kích thước.
6. **Hồ sơ liên kết sống:** mặt đứng nội thất từng vách, rồi mặt cắt, rồi mặt đứng ngoài.
7. **Ảnh cho AI và vật liệu vân:** ảnh nét, ảnh độ sâu, thư viện vật liệu, ô tìm đồ Poly Haven, Sketchfab trong app.

Bước 2 và 4 nặng nhất, mỗi bước chia làm vài luồng. Mỗi luồng vẫn theo cách làm trong `NGUYEN-TAC-SADCU.md`.

## Dữ liệu 2D đã chừa sẵn cho 3D

- **Tam cấp, cầu thang** (12/12/2026): `e.st` có cao độ đáy `z0` (mét, null là tự: tam cấp đỉnh ±0.000, thang đáy ±0.000), chênh cao `H`, số bậc, rộng bậc, rộng vế, chiếu nghỉ, dày bản `t`. Đủ để dựng khối bậc và bản thang khi lên 3D, không cần vẽ thêm. Lưu trong XDATA của DXF nên mở lại vẫn còn.
- **Tường theo trục** (12/12/2026): `e.wt.s` giữ đường tâm, dày, lệch của từng đoạn tường theo trục. Lên 3D chỉ cần thêm cao tường theo tầng là dựng được khối tường, không phải dò lại từ polyline.
