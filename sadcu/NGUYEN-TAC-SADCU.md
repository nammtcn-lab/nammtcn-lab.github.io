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
- Mỗi lệnh, tính năng mới làm xong phải gửi Nam ảnh chụp ví dụ đã vẽ được (cả máy tính và điện thoại nếu khác nhau), kèm lúc báo PR. Chụp bằng Playwright, lưu vào `/mnt/project-files/sadcu/` rồi đính kèm (Nam chốt 12/12/2026).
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
- Thanh công cụ vẽ trên điện thoại phải vừa một hàng (máy rộng 375 và 390). Hiện có 11 nút, nút rộng 28 (27 ở máy 375). Thêm nút thì thu nút lại trong `@media (max-width: 430px)` của `sadcu.css`, đo bằng Playwright.
- **Thanh công cụ xoay ngang, dọc** (Nam chốt 12/12/2026): giữ tay (giữ chuột) trên 3 chấm kéo của thanh công cụ là xoay ngang hoặc dọc, hoặc Cài đặt, mục "Thanh công cụ": Tự động, Dọc, Ngang (lưu ở `SET.tbo`).
  - Máy tính, iPad: Tự động là dọc mép trái như cũ. Ngang là nằm ngang giữa trên cùng (chỗ tiện bấm lệnh bằng chuột), dòng nhắc và thanh Sửa block tự lùi xuống dưới thanh. iPad dọc, màn hẹp hơn 1180 thì thanh ngang nằm hàng thứ hai cho khỏi đè logo và thanh lệnh chung.
  - Điện thoại: Tự động là ngang ở đáy như cũ (vừa một hàng). Dọc là đứng dọc mép trái.
  - Chỗ kéo đặt nhớ riêng cho mỗi chiều: kéo thanh dọc sang mép phải, xoay ngang thì lên giữa trên cùng, xoay dọc lại thì về đúng mép phải. Chạm 2 lần vào chấm kéo là về chỗ mặc định của chiều đang dùng.
  - Code ở `posKey()`, `placeTools()`, `applyBg()` trong `app.js`; CSS `[data-tbo]` cuối `sadcu.css`; chỗ kéo lưu trong `sadcu-pos` với khoá `tools` (chiều mặc định của máy) và `toolsX` (chiều đã xoay).
- Thanh lệnh khi chọn (Offset, Scale, Mảng, Rã…) cũng phải vừa một hàng trên máy 375 khi chọn một hình: nút rộng 37 trong `@media (max-width: 430px)`.
- Chạm chỗ trống khi đang trong lệnh (dim…) thì thoát về lệnh chọn.
- **Chuột phải kết thúc mọi lệnh** (như Enter của AutoCAD; Nam chốt 13/12/2026): mọi lệnh vẽ và sửa (line, polyline, tường, chữ nhật, tròn, cung, hatch chạm vùng, trim, offset, mảng, copy, copy tăng số, move, xoay, scale, stretch, đám mây, lưới trục, gióng, mũi tên hướng, đo, dim…) đều kết thúc được bằng chuột phải. Space, Enter, Esc giữ như cũ.
  - Đang gõ số dở thì chuột phải là nhận số (như Enter). Đang cầm nút kéo mà gõ số thì cũng nhận số.
  - Không gõ số thì chuột phải giống Space: polyline, tường đang vẽ thì giữ phần đã vẽ; lệnh nào có `endKey()` thì chốt phần đang dở và ở lại lệnh, bấm chuột phải lần nữa là về lệnh chọn.
  - Lệnh nhiều bước mà chuột phải phải là "nhận bước này" (lưới trục khi gõ nhịp, cầu thang đang sửa) thì cho lệnh `enterKey()` trả `true`.
  - Lệnh chọn trơn: chuột phải chỉ bỏ thao tác đang dở, không bỏ chọn.
  - Vùng vẽ không bao giờ bật menu chuột phải của trình duyệt; đang trong lệnh thì cả ngoài vùng vẽ cũng không (trừ ô gõ chữ).
  - Lệnh mới không phải viết gì cho chuột phải, chỉ cần `cancel()` giữ phần đã vẽ (hoặc `endKey()` nếu muốn ở lại lệnh). Code ở `rightEnd()` trong `app.js`, gọi từ `pointerdown` của vùng vẽ. Shift + chuột phải vẫn là bắt điểm "From".
- **Bàn phím số trên máy tính** (Nam chốt 13/12/2026): dùng chuột (có bàn phím thật) thì không hiện bàn phím số ảo, gõ số hiện thẳng trong ô số (có con trỏ nhấp nháy), Enter, mũi tên như cũ. Bấm ô số (có hình bàn phím nhỏ) hoặc nút bàn phím ở nhộng tỷ lệ là bật, tắt bàn phím số ảo, nhớ lần trước (`SET.kpm`: `an`, `hien`, cũng có trong Cài đặt). Chạm ô số của lệnh (thang, gióng, đánh số…) cũng không bật bàn phím ảo. Điện thoại, iPad chạm tay, bút giữ như cũ (`SET.kp`). Nhận máy tính theo lần bấm gần nhất ở bất kỳ đâu (chuột hay ngón tay), nên máy cảm ứng có chuột dùng gì theo nấy. Code ở `wantsKeypad()`, `kpDeskToggle()` trong `app.js`.
- **Gõ rộng, cao chữ nhật** (Rectang, chip Chữ nhật của tường; Nam chốt 13/12/2026): chạm góc đầu rồi gõ `2000,140` hoặc `2000.140` (nhanh hơn CAD), vẫn nhận `@2000,140` và `2000` Tab `140` cho ae quen CAD. Ở ô hai số này dấu chấm là dấu tách (mm ít khi lẻ); ô một số vẫn giữ số lẻ. Code ở `pair()` trong `app.js`.
- **Dấu phẩy, dấu chấm, Tab đều là tách 2 số, ở MỌI ô nhập số** (Nam chốt 13/12/2026: vẽ mm chẳng khi nào ra số thập phân): `2000,140` = `2000.140` = `2000` Tab `140` = `2000 140`, là dài,rộng hay dx,dy tuỳ lệnh. Áp cho vẽ chữ nhật, tường chữ nhật, Line/Polyline/Arc gõ điểm, Move/Copy/Stretch, gõ số khi đang kéo grip hay cầm hình, From, Array, Fillet/Chamfer 2 khoảng, Lưới trục (chuỗi nhịp `3000.3600.3000` và số trục), cầu thang (`770.350`). Tab không bao giờ nhảy khỏi bản vẽ khi đang có lệnh nhận số; Tab hai lần không thêm dấu tách thừa. Ngoại lệ, chấm vẫn là thập phân: ô chỉ nhận một số mà số lẻ có nghĩa (hệ số Scale `0.5`, góc xoay, góc sau `<` như `600<22.5`, cote/cao độ gõ mét `3.52`, độ dốc `2.5`%) và số có đuôi đơn vị kiểu SketchUp (`3.6m`, `36.5cm`). Code dùng chung một hàm `splitNums()` (và `hasSep()`) trong `app.js`, chỗ nhập số mới phải gọi hàm này, không tự `split(',')`.
- **Gõ số khi đang cầm nút kéo, cầm hình** (kiểu dynamic input của AutoCAD; Nam chốt 13/12/2026): đang giữ chuột trên nút kéo (grip: cạnh, đỉnh, góc… như Stretch) hoặc giữ chuột kéo hình đi, gõ số trên bàn phím thật là dời đúng khoảng đó theo hướng đang kéo (`x,y` là dời theo X, Y). Số đang gõ hiện trong ô số cạnh con trỏ (viền hồng, xem mục Dim chạy và ô số cạnh con trỏ ngay dưới), hình xem trước nhảy theo số. Enter hoặc thả chuột là áp, Esc là bỏ số (về theo chuột), Backspace xoá. Không cần ô số. Lệnh khác có nút kéo (qua proxy) cũng dùng được. Code ở `liveKey()` trong `selTool()`, `liveApply()`, `liveBox()` trong `app.js`.
- **Dim chạy và ô số cạnh con trỏ** (giống Dynamic Input của AutoCAD; Nam chốt 13/12/2026, sau lỗi kéo điểm giữa cạnh tường mà không biết đang dời bao nhiêu, còn bao xa tới góc tường kia):
  - Kéo nút (đầu, giữa line; đỉnh, giữa cạnh polyline; cạnh, góc rectang; tâm tròn; điểm đặt block) và lệnh Move, Copy, Stretch: hiện 2 dim tạm. Dim tím **"Dời X"** từ điểm cầm tới điểm đang kéo. Dim hồng **"Còn Y"** từ phần đang dời tới nét gần nhất phía trước theo đúng phương đang kéo, có dấu × ở chỗ sẽ chạm. Đích tính cả nét khác lẫn phần đứng yên của chính hình đang sửa (kéo cạnh tường thì thấy còn bao xa tới góc trong của tường đó). Bỏ qua chữ, dim, hatch chạm vùng, ô tên phòng; chỉ dò nét trong màn hình.
  - Kéo nguyên hình (cầm hình kéo đi, nút dời trên vòng nút) đã có số khoảng cách hai bên kiểu Figma (`smartGap`), giữ như cũ.
  - Ô số cạnh con trỏ luôn hiện suốt mọi lệnh có gõ số (vẽ, Move, Copy, Xoay, Scale, Stretch, Offset, đổi dài…) và lúc đang cầm nút kéo, cầm hình: nhãn bên trái (lấy từ `kpLab`), số mờ là số đang theo chuột (Move, Copy, Stretch: khoảng dời; Xoay: góc; Scale: hệ số; Offset: khoảng offset). Gõ là thay số (viền hồng, có con trỏ nhấp), ↵ là áp, Esc bỏ số. Kiểu gõ cũ giữ nguyên: `2000,140`, `2000 Tab 140`, `3600mm`, mũi tên hướng. Thanh ô số dưới đáy và bàn phím số ảo vẫn như cũ. Điện thoại, iPad: ô nổi lên trên ngón tay cho khỏi bị che.
  - Code: `drawLiveDims()` (dim Dời, Còn), `movGeo()` (tách phần đang dời từ cặp hình gốc, hình xem trước), `gapAlong()` (dò tia theo phương kéo, cả tia ngược từ đầu nét đích về cạnh đang dời), `gapScene()` (nét quanh màn hình, nhớ theo khung nhìn, `afterChange()` xoá), `drawDynBox()` (ô số) trong `app.js`. Lệnh mới có gõ số thì cho `dynVal()` trả số mờ; không có thì ô tự lấy khoảng từ `tool.base` tới điểm bắt. Nút kéo mới muốn có dim thì thêm vào `LIVE_GRIP`.
- **Ô gõ lệnh tắt kiểu CAD** (Nam chốt 13/12/2026, cho ae quen AutoCAD chuyển dần sang): gõ chữ khi đang ở bản vẽ (không trong ô chữ) là hiện ô lệnh nhỏ cạnh con trỏ (chạm tay thì ở giữa phía dưới), có gợi ý tự hoàn thành. Gõ alias rồi Space, Enter hoặc chuột phải là vào lệnh. ↑↓ chọn gợi ý, Tab điền gợi ý, Backspace xoá, Esc thoát. Phím `?` mở bảng lệnh tắt.
  - **Chung sống với phím một chữ:** phím một chữ vẫn chạy ngay như cũ (L rồi chạm là vẽ line, O rồi chạm là đặt cột). Gõ tiếp chữ thứ hai thì lệnh vừa chạy bị bỏ (cả Rã, Nối đã sửa bản vẽ cũng trả lại), ô lệnh chờ alias dài (LA, TR, CO…). Gõ một chữ rồi Space là lấy nghĩa CAD của chữ đó. Chữ có nghĩa khác nhau giữa SADCU và CAD: O (Cột / Offset), H (Cầu thang / Hatch), U (Đám mây / Undo), Z (Cao độ / Zoom), B (Callout / Block), X (Trim / Explode), E (Kéo tới, Rã / Erase), F (Vừa màn hình / Fillet), T (Leader / Text), I (Mirror khi chọn / Insert). Ô lệnh ghi rõ "Bấm luôn vào bản vẽ: Cột (phím O)".
  - Gõ đủ alias dài rồi bấm luôn vào bản vẽ cũng được (TR rồi vuốt là Trim).
  - **Lệnh cần chọn hình** (Move, Copy, Rotate, Scale, Mirror, Array, Erase, Explode, Join, Fillet, Chamfer, Matchprop, Block…): chọn trước rồi gõ thì chạy luôn; gõ trước thì dòng nhắc "chọn hình rồi Space", chọn xong Space, Enter, chuột phải hoặc nút "Xong chọn" (như CAD).
  - **Space, Enter khi rảnh tay** (lệnh chọn, không chọn gì, không gõ số): lặp lệnh vừa dùng như CAD, có báo "Lặp lệnh: …". Tắt được trong Cài đặt (`SET.rep`). Đang chọn hình thì Space vẫn bỏ chọn như cũ.
  - Bắt phím theo `ev.code` cho khỏi vướng Unikey; chữ có dấu Unikey đổi ra (ả, ư, đ…) thì quy ngược về phím Telex (`deTelex()`), nên AR, W vẫn đúng khi quên tắt bộ gõ.
  - Cài đặt: "Ô gõ lệnh tắt" Bật / Tắt (`SET.cl`; tắt thì phím một chữ chạy như cũ) và nút "Xem, sửa lệnh tắt". Bảng lệnh tắt tìm được, sửa alias từng lệnh (cách nhau dấu cách, lưu ở `sadcu-alias`), alias trùng thì chuyển sang lệnh mới sửa, có nút "Về mặc định".
  - Không hiện khi đang có bảng nổi (chào, khung tên, xuất…). Điện thoại không có bàn phím thật nên không dùng.
  - **Lệnh mới phải thêm alias:** một dòng vào `CMD` (tên, hàm chạy, `1` nếu cần chọn hình trước) và alias vào `ALIAS0` trong `app.js`; nếu là công cụ (`setTool`) thì thêm vào `TOOL_CMD` để Space lặp được. Ghi thêm vào bảng dưới.
  - Code ở `clStart()`, `clKey()`, `clGo()`, `specUndo()`, `runCmd()`, `spaceAct()`, `clList()` trong `app.js`; CSS `.cmdl`, `.lcard` cuối `sadcu.css`.
  - Bảng alias mặc định:

    | Lệnh | Alias |
    |---|---|
    | Line | L, LINE |
    | Polyline (line tự nối) | PL, PLINE |
    | Rectang | REC, RECTANG, RECTANGLE, R |
    | Circle, Arc | C, CIRCLE · A, ARC |
    | Tường, Cột | W, WALL, TUONG · COL, COT, COLUMN |
    | Hatch | H, BH, HATCH |
    | Chữ · Chữ, leader | T, DT, MT, TEXT, MTEXT · Q, LE, QLEADER, MLD |
    | Dim · dim dãy · dim góc · dim R, Ø | D, DIM, DLI, DAL · QDIM · DAN, DIMANG · DRA, DDI, DIMRAD, DIMDIA |
    | Cao độ, Lưới trục, Gióng | CD, COTE, LEVEL · G, GRID, AXIS · Y, XL, XLINE |
    | Callout, Đám mây, Cầu thang | CALLOUT, CT · REVCLOUD, REV, DM · STAIR, THANG |
    | Đếm block, Đo, m² | P, TKB, BCOUNT · K, DI, DIST, AA, AREA, MEA |
    | Trim, Kéo tới, Bẻ, Stretch | TR, TRIM · EX, EXTEND · BR, BREAK · S, STRETCH |
    | Offset | O, OFFSET |
    | Move, Copy, Rotate, Scale, Mirror | M, MOVE · CO, CP, COPY · RO, ROTATE · SC, SCALE · MI, MIRROR |
    | Mảng | AR, ARRAY, N |
    | Xoá, Rã, Nối | E, ERASE, DEL · X, EXPLODE · J, JOIN |
    | Bo góc, Vát góc | F, FILLET · CHA, CHAMFER |
    | Cọ lăn sơn | MA, MATCHPROP |
    | Nhóm, Bỏ nhóm | GROUP · UNGROUP |
    | Tạo block, Sửa block, Thư viện | B, BLOCK · BE, BEDIT · I, INSERT |
    | Layer, Cài đặt | LA, LAYER · OP, OPTIONS |
    | Hoàn tác, Làm lại, Vừa màn hình | U, UNDO · REDO · Z, ZE, ZOOM |
    | Chọn | V |
    | Lưu DXF, Xuất ảnh PDF, Mở file | SAVE, QSAVE · PLOT, PRINT · OPEN |
    | Bảng lệnh tắt | ALIAS, LENH, ? |
- **Lệnh sửa luôn hiện hình** (Nam chốt 13/12/2026, sau lỗi gõ M thì hình biến mất): mọi lệnh sửa (Move, Copy, Xoay, Scale, Mirror, Stretch, Mảng, copy tăng số, kéo hình, nút Kéo, Xoay trên vòng nút…) không bao giờ ẩn hình đang sửa.
  - Lúc chọn điểm gốc (điểm cầm, điểm quay, điểm 1 trục, điểm gốc mảng theo đường…): hình hiện bình thường như ngoài lệnh (không nét đứt chọn, không nút kéo che), bắt điểm được ngay trên hình (đầu mút, giao, trung điểm…), như AutoCAD.
  - Lúc kéo tới điểm đến: bản xem trước màu tím đi theo con trỏ, hình gốc vẫn ở chỗ cũ nhưng mờ đi (vẫn bắt điểm được). Copy, Mirror hay Xoay có Giữ bản gốc thì hình gốc không mờ.
  - Code: dùng tập `fade` (vẽ mờ 0.3 trong `render()`, vẫn bắt điểm, không hiện nút kéo), không dùng `hide` (mất hẳn, không bắt điểm) cho hình đang sửa. `setTool()` xoá cả hai. Lệnh sửa mới đặt `plainSel: true` và chỉ thêm vào `fade` khi đã có bản xem trước (xem `busy()`, `vis()` trong `xformTool()`, `vis()` trong `stretchTool()`, `setHide()` của Mảng).
- Bắt điểm gồm đầu mút, trung điểm, tâm, giao, vuông góc, gần nhất. Lệnh nào cần khoảng cách thì cho bắt điểm, khỏi phải gõ số (copy, offset…).
- **Dấu bắt điểm hiện ở mọi lệnh** (Nam chốt 13/12/2026, sau khi vẽ Rectang, quét Khung khoét lên tường hatch mà không biết đang bắt vào đâu):
  - Dấu kiểu OSNAP AutoCAD, có viền nền để nổi trên tường hatch, kèm nhãn ngắn dạng viên thuốc: ô vuông = Điểm cuối (cả đỉnh polyline, góc tường hatch), tam giác = Trung điểm, tròn = Tâm, thoi = Góc phần tư, X = Giao điểm / Chạm nét, góc vuông = Vuông góc, đồng hồ cát = Gần nhất. Đường gióng nét đứt hồng, chỉ có gióng thì nhãn "Gióng".
  - Nhãn nằm bên trái dấu (bên phải dưới là ô số đi theo con trỏ); cảm ứng thì nhãn nằm phía trên vì ngón tay che phía dưới.
  - Con trỏ nằm trên cạnh có sẵn (line, polyline, cạnh tường đã hatch) mà không gần đầu mút, giao…: luôn bắt **Gần nhất**, đặt đúng lên nét, cả điểm đầu (chưa có điểm gốc) lẫn điểm sau. Gióng từ điểm đã bắt cắt cạnh thì bắt đúng chỗ cắt (Chạm nét). Không bắt nét hatch, đường nối ẩn của tường (`tw`), chữ, dim.
  - Góc polyline, đầu 2 nét chạm nhau là Điểm cuối, không gọi Giao điểm.
  - **Gần nhất khoá vào nét, dọc nét vẫn nhảy theo bước lưới** (Nam chốt 13/12/2026, Khung khoét ra 1688.2): vuông góc với nét thì dính đúng nét (không hở), dọc theo nét thì làm tròn theo lưới (nét ngang, đứng: toạ độ dọc nét theo lưới như điểm tự do; nét xiên: khoảng cách từ đầu nét), không vượt đầu nét, nên số đo luôn chẵn. Gần Điểm cuối, Trung điểm, Giao thì bám điểm đó. Code: `stepOnSeg()`.
  - Bắt nét thắng khoá trục (F8) như OSNAP thắng ORTHO: Move, Copy, kéo nét tới sát nét kia là bám nét kia, khít đúng khoảng cách thật.
  - Nét thật thắng gióng và bước lưới: con trỏ sát cạnh có sẵn mà đường gióng (từ điểm đã bắt) lệch khỏi cạnh vài ly thì bám cạnh (Gần nhất, hoặc chỗ gióng cắt cạnh), không để khe hở với nét song song (Nam báo 13/12/2026: kéo chữ nhật tới tường còn hở 3.7mm). Bước lưới (1cm) chỉ dùng khi không bắt được nét nào; gõ số thì luôn đúng số.
  - Ấn rồi kéo một phát (Rectang, Khung, Move…): điểm bắt lúc đặt bút giữ dấu mờ (`pinSnap`) tới khi nhấc bút, nên kéo xong vẫn thấy góc đầu chốt ở đâu. Cảm ứng không rê được thì đặt ngón là thấy dấu ngay.
  - Góc đối của chữ nhật (Rectang, Khung khoét, tường chữ nhật, kéo khung xuất) không ép trục X/Y từ góc đầu (ép trục thì chạm 2 góc ra hình dẹt, không tạo được), chỉ gióng ngang dọc từ góc đầu: dùng `cornerSnap()`.
  - Code: một chỗ dùng chung. `snapAt()` (bọc `snapCore()`) trả `{p, k, guides}`; lệnh chỉ cần gán `snapRes = snapAt(...)` trong `move()` là có dấu, `drawSnap()` / `snapMark()` vẽ. Lệnh mới phải gọi `snapAt()` ở `down()`/`move()`/`up()` chứ không tự tính điểm, để có dấu và `pinSnap`. Lệnh cần chọn "điểm thật" thì lọc `k` khác `nea`, `trk`.
- Kéo chọn từ phải sang trái: chạm vào vật là chọn, không cần bao kín (kể cả chữ, dim, block).
- Kéo chọn từ trái sang phải: phải bao kín mới chọn.

## Từng lệnh

- **Join (nối nét rời)** (Nam chốt 13/12/2026): chọn các line, arc, polyline hở chạm đầu nhau thì có nút Nối ngay trên hình (hàng nút trên, cạnh Nhóm, Copy), trên thanh lệnh khi chọn, và phím J. Nối thành một polyline liền, khép kín thì thành hình kín.
  - Hở nhẹ vẫn nối (dưới khoảng 5px trên màn, tối đa 20 ly). Chồng một đoạn thẳng hàng cũng nối. Đoạn thẳng hàng liền nhau gộp thành một đoạn.
  - Chọn một phần đường bao là đủ: tự kéo theo các nét cùng layer chạm đầu, đang hiện, không khoá. Chỗ rẽ nhánh (một đầu chạm từ 2 nét chưa chọn trở lên) thì dừng, không đoán.
  - Khác Gộp: Gộp là union các hình kín, Join là nối nét hở. Hai nút không hiện cùng lúc (Gộp được thì ẩn Nối).
  - Code ở `joinPlan()`, `joinTail()`, `joinClean()`, `doJoin()` trong `app.js`; nút vòng `data-r="join"`.

- **Dim:**
  - Chạm hai điểm để đo.
  - Hoặc chạm hay kéo từ một cạnh ra thì đo hết cạnh đó.
  - Đo nối tiếp được. Chạm chỗ trống là kết thúc.
  - Trên máy tính: chuột phải, Space hoặc Esc là kết thúc lệnh (kể cả khi đang gõ số dở). Đang trong lệnh thì chuột phải không bật menu của trình duyệt.
  - Dim liên kết: chân dim nằm đúng điểm bắt của một hình (đầu mút, trung điểm, tâm, góc, điểm của block như cửa) thì hình đổi (kéo grip, gõ số, dời, xoay, đổi rộng cửa…) dim tự chạy theo và đổi số. Dim xiên theo cạnh thì vẫn xiên theo cạnh mới. Cả hình lẫn dim cùng được dời thì dim chỉ dời một lần. Code ở `dimFollow()` trong `app.js`, chạy trong `afterChange()`.
- **Dim nhanh cả dãy** (chip "Dãy" trên thanh nhắc của Dim, kiểu QDIM của AutoCAD, `ddQ` của YQArch):
  - Không thêm nút trên thanh công cụ. Trong lệnh Dim có chip "Dãy"; trong Dãy có chip "Dim" để quay lại dim thường. Nút Dim vẫn sáng.
  - Vuốt ngón tay, bút hoặc kéo chuột một nét cắt qua dãy tường, cửa: hiện ngay các hàng dim xem trước. Nét gần ngang thì dim ngang, gần đứng thì dim đứng (lệch dưới 15°), xiên hơn thì dim xiên theo nét vuốt.
  - Xong thì chạm chỗ đặt hàng dim (rê chuột là thấy hàng dim chạy theo), hoặc bấm "Xong" để đặt đúng như xem trước. Xem trước tự đặt ra phía ngoài dãy, cách mép 1 khoảng hàng. Vuốt lại là đổi nét.
  - Ba hàng, xếp từ trong ra ngoài như mặt cắt Nam gửi, bật tắt bằng chip "Chi tiết", "Trục", "Tổng" (nhớ lần trước, phải bật ít nhất một hàng):
    - **Chi tiết:** mép tường (layer TUONG, tường hatch, layer tên có "tuong", "wall") và hai mép lỗ cửa, cửa sổ (không lấy cánh, cung mở). Nét vuốt không qua tường, cửa nào thì lấy mọi nét nó cắt qua.
    - **Trục:** nét trục (layer NET-TRUC, tên có "truc", "axis", "grid"; bỏ qua bóng số của lưới trục). Chưa có lưới trục thì lấy tâm tường (giữa hai mặt của cùng một tường dày 20–600). Hàng trùng hàng chi tiết thì bỏ.
    - **Tổng:** một dim từ đầu tới cuối dãy. Chỉ có 2 điểm thì bỏ (trùng hàng chi tiết).
  - Chip "Cách 8mm" đổi khoảng cách hàng 6, 8, 10, 12 mm trên giấy (nhân tỷ lệ bản vẽ). Không bật bàn phím số cho khỏi che bản vẽ trên điện thoại.
  - Dim tạo ra là dim thẳng thường, theo cài đặt dim (đầu dim, số dim, chân dim cách vật). Chân dim đặt ở đầu cạnh tường gần hàng dim, tâm tường đặt ở trung điểm mép đầu tường, nên là dim liên kết: dời tường, kéo grip, Stretch thì dim chạy theo, số đổi. Cạnh xiên, cung thì chân dim nằm đúng chỗ cắt (không liên kết).
  - Mỗi lần đặt là một bước hoàn tác. Đặt xong vẫn ở lệnh, vuốt tiếp dãy khác. Ctrl+Z khi chưa đặt là bỏ nét vuốt.
  - Kết thúc: chạm chỗ trống khi chưa vuốt, nút Xong khi chưa vuốt, chuột phải, Space hoặc Esc.
  - Code ở `dimQTool()`, `qdimHits()`, `qdimRows()`, `qdimMake()` trong `app.js`; cài đặt lưu ở `sadcu-qdim`.
- **Dim góc, dim bán kính, đường kính** (chip "Góc, R" trên thanh nhắc của Dim, như DIMANGULAR, DIMRADIUS, DIMDIAMETER của AutoCAD):
  - Không thêm nút trên thanh công cụ. Trong lệnh Dim có chip "Góc, R"; vào dim góc thì thanh nhắc có chip Thẳng, Góc, "R, Ø"; vào dim bán kính thì có Thẳng, Góc, R, Ø (nhớ R hay Ø dùng lần trước). Nút Dim vẫn sáng.
  - **Dim góc**, ba cách, tự nhận theo chỗ chạm đầu tiên:
    - Chạm khúc giữa 2 nét thẳng (line, cạnh polyline, rectang, nét trong block), hoặc ấn vào nét này kéo sang nét kia. Hai nét không cần chạm nhau. Hai nét song song thì báo.
    - Chạm đỉnh góc (bắt điểm đầu mút, giao…) rồi chạm 1 điểm trên mỗi cạnh (kiểu 3 điểm).
    - Chạm vào cung (arc, góc bo polyline): đo góc ở tâm cung, chân dim đi từ hai đầu cung.
  - Xong thì rê ra chỗ đặt cung rồi chạm (ấn rồi kéo thì thấy xem trước, thả tay là đặt). Rê sang góc nào thì đo góc đó: hai nét cắt nhau có 4 góc (góc kề bù, góc đối đỉnh); kiểu 3 điểm, kiểu cung thì có góc trong và góc ngoài (trên 180°). Nét không chạm tới cung thì tự kéo chân dim ra tới cung.
  - Số ghi độ, lẻ 1 số (45°, 22.5°). Đầu dim theo cài đặt (gạch chéo, chấm, mũi tên); số theo cài đặt "Số dim" (theo đường dim thì xoay theo cung, đọc xuôi; luôn nằm ngang thì đứng ngang). Cỡ chữ, tỷ lệ như dim thẳng.
  - **Dim bán kính, đường kính:** chạm cung, đường tròn hay góc bo polyline (cả đồ trong block), rồi chạm chỗ đặt chữ; hoặc ấn vào cung rồi kéo ra thả tay là đặt luôn. Chữ ngoài vòng thì nét dẫn chạy từ cung ra, gạch dưới chữ; chữ trong vòng thì nét đi từ tâm (R) hoặc xuyên tâm (Ø). Ghi "R600", "Ø1200".
  - Dim bán kính, đường kính luôn dùng mũi tên đặc (vạch xiên trên cung nhìn như nét cắt), dim góc theo cài đặt đầu dim.
  - Liên kết sống: đầu nét, đỉnh, tâm cung của dim góc nằm ở điểm bắt của hình thì hình đổi (kéo grip, dời, xoay, Stretch…) dim chạy theo, số góc đổi, cung giữ đúng góc đang đo. Dim bán kính bám theo cung, đường tròn có đúng tâm và R: đổi R (kéo grip, đổi bo góc polyline), dời tâm là số đổi, chữ giữ khoảng cách tới cung. Dời cả hình lẫn dim thì dim chỉ dời một lần.
  - Chọn dim góc, bán kính có một nút kéo: kéo cung (sang góc khác là đo góc đó), kéo chữ. Move, Copy, Xoay, Mirror (số vẫn đọc xuôi), Scale, Stretch, Rã (ra nét, cung, chữ) đều dùng được. Nút cắt chân dim chỉ hiện khi có dim thẳng.
  - Lưu DXF ra đúng loại DIMENSION của AutoCAD: góc 2 nét (kiểu 2), góc 3 điểm (kiểu 5), đường kính (kiểu 3), bán kính (kiểu 4), kèm block hình dim để CAD nào cũng thấy. Mở DXF, DWG có các loại dim này thì giữ là dim, số tự đo.
  - Vẽ xong vẫn ở lệnh, dim tiếp được. Ctrl+Z khi đang dở là lùi một bước. Kết thúc: chạm chỗ trống, chuột phải, Space hoặc Esc.
  - Code ở `dimAngTool()`, `dimRadTool()`, `angSector()`, `angRefit()`, `angGeo()`, `radGeo()`, `radFollow()` trong `app.js`; dim góc có `k: 'ang'` (nét 1 là `p1→p2`, nét 2 là `p3→p4`, kiểu 3 điểm thì `p1 = p3` là đỉnh, `ka: 1` là góc của cung), dim bán kính `k: 'rad'`, đường kính `k: 'dia'` (tâm `c`, bán kính `r`). `q` là chỗ đặt cung hoặc chữ. Ghi DXF ở `writeDxf()`, đọc ở `readDxf()` trong `dxf.js`.
- **Trim** (nút kéo, phím X; chip "Kéo tới" là Extend, xem dưới):
  - Không cần chọn nét làm biên trước: mọi nét đang hiện (kể cả nét trong block) đều là biên cắt, như Trim nhanh của AutoCAD.
  - Vuốt ngón tay, bút hoặc kéo chuột qua đoạn thừa: nét nào bị đường vuốt cắt qua thì cắt luôn tới chỗ giao gần nhất hai bên. Vuốt một đường cắt được nhiều nét.
  - Bấm hay chạm vào đoạn thừa cũng cắt. Trên máy tính, rê chuột tới đâu đoạn sắp cắt hiện nét đứt đỏ tới đó.
  - Line, circle, arc không có gì cắt qua thì bị xoá cả nét.
  - Polyline, rectang: phía nào không có chỗ giao thì lấy đỉnh của cạnh đang chạm làm biên. Ví dụ chữ U treo dưới line, bấm cạnh đáy thì chỉ mất cạnh đáy, còn hai chân (Nam chốt 12/12). Rectang không có gì cắt qua, bấm một cạnh thì mất cạnh đó, còn lại polyline hở.
  - Đầu cung nằm đúng trên một nét khác (cung đã cắt trước đó) vẫn tính là chỗ giao. Hàm `inSweep` trong `hinh.js` cho lệch số lẻ ở cả hai đầu cung, đừng bỏ.
  - Cắt được line, polyline (cả cung, cả góc bo), rectang, circle, arc. Rectang bị cắt thành polyline hở, circle thành arc. Hình có hatch, hình đang khoá thì không cắt, có báo.
  - Cả một lượt vuốt là một bước hoàn tác.
  - Kết thúc lệnh: chạm chỗ trống, nút Xong, chuột phải, Space hoặc Esc.
  - Code ở `trimTool()` trong `app.js` (cùng `trimPlan`, `pathPiece`).
  - **Khoét tường bằng Trim** (Nam hỏi 13/12/2026, vẽ tường kiểu CAD): tường đã hatch (TUONG, ANSI31) mà có 2 line ô cửa hoặc chữ nhật ô cửa cắt ngang, chạm (hoặc vuốt) vào lòng tường giữa các nét đó là bỏ đoạn tường ấy, tường tách đoạn, giữ hatch; rê chuột thấy đoạn sắp khoét tô đỏ. Nét ô cửa nằm trọn trong chỗ khoét thì xoá theo (line, chữ nhật vừa khít tường); nét thò ra ngoài thì giữ. Chạm sát một nét (≤ 4px và ≤ 1/4 bề dày tường) vẫn là Trim nét đó. Không có nét cắt ngang thì báo, không xoá cả tường. Code ở `wallCutPlan()`, `wallCutDo()`, `cutAt` trong `trimTool()`.
  - **Khung khoét** (chip "Khung" trong Trim; Nam chốt 13/12/2026 để đục ô cửa trước khi thả đồ thư viện): vẽ chữ nhật như Rectang (kéo một phát, chạm 2 góc có bắt điểm, hoặc chạm góc rồi gõ `rộng,cao`), khung đè lên tường đã hatch là khoét luôn phần tường trong khung, tường tách thành các khối riêng có nét bịt đầu, không để lại hình chữ nhật. Khung to hơn bề dày tường cũng được. Ở lại lệnh để khoét tiếp, chip "Trim" để quay lại. Tường nhận cả tường hatch mẫu khác (layer bất kỳ) và tường hatch chạm vùng không viền, miễn là dải mỏng (`cutWallOk()`, Nam báo 13/12/2026 khung không khoét được tường hatch mẫu khác): nét viền rời của tường bị cắt bỏ phần trong khung (`clipOut()`), tường hatch không viền thì tự thêm nét bịt đầu (`boxCaps()`). Mép khung lệch vào trong mép tường tới 15 ly (hoặc ~6px trên màn) thì tự đẩy ra quá mặt tường 0,5 ly cho tường đứt hẳn, khỏi còn dải mỏng nối 2 khối (`boxSnap()`). Trong Khung, chạm vào chữ nhật (hình kín) vẽ sẵn đè lên tường là khoét theo hình đó rồi xoá hình. Code ở `rectTool({ cut })`, `boxCut()` trong `app.js`.
  - **Chip "Khoét tường" khi chọn hình** (như Solid Tools trừ khối; Nam chốt 13/12/2026): chọn một hay nhiều rectang, polyline kín, hình tròn (không hatch, không phải tường) đang đè lên tường đã hatch thì thanh nhắc có "Khoét tường (N)": trừ các hình khỏi tường cả lượt rồi xoá các hình đó, một bước hoàn tác. Code ở `boxWalls()`, `boxCutSel()`.
- **Kéo tới** (Extend, chip "Kéo tới" trong lệnh Trim, phím E khi không chọn gì; Nam yêu cầu 13/12/2026):
  - Không thêm nút. Trong Trim bật chip "Kéo tới" (nút Trim vẫn sáng). Phím E (khi không chọn gì; đang chọn thì E vẫn là Rã) vào thẳng Trim ở kiểu kéo tới, phím X vào Trim cắt. Phím E bắt theo `ev.code === 'KeyE'` cho khỏi vướng Unikey.
  - Giữ Shift trong Trim là kéo tới, giữ Shift trong kéo tới là Trim, như AutoCAD. Dòng nhắc đổi theo khi nhấn, nhả Shift.
  - Không cần chọn biên trước: chạm gần đầu nào thì đầu đó kéo dài theo phương của nó tới nét gần nhất gặp được (mọi nét đang hiện, kể cả nét trong block; không tính dim, chữ). Line theo phương thẳng, cung theo vòng tròn (không quá một vòng), polyline hở theo đoạn đầu hoặc đoạn cuối (đoạn cung thì kéo cung). Đầu nào gần thì tính theo nửa chiều dài nét.
  - Vuốt qua nhiều nét là kéo cả loạt (mỗi nét kéo một lần trong một lượt vuốt), cả lượt là một bước hoàn tác.
  - Không có gì để kéo tới thì báo nhẹ "Không có nét nào để kéo tới". Hình kín, hình có hatch, hình khoá thì không kéo, có báo.
  - Máy tính: rê chuột thấy đoạn sắp kéo thêm nét đứt tím. Kết thúc: chạm chỗ trống, Xong, chuột phải, Space, Esc.
  - Code ở `extPlan()`, `extOk` trong `app.js`, chung `trimTool()` (biến `ext`, `shiftKey()`). Polyline đám mây sửa nét thì thành polyline thường.
- **Bẻ nét** (chip "Bẻ" trong lệnh Trim, như BREAK của AutoCAD; Nam chốt 12/12/2026):
  - Không thêm nút. Trong Trim có chip "Bẻ"; trong Bẻ có chip "Trim" để quay lại. Nút Trim vẫn sáng.
  - Chip "1 điểm": chạm một điểm trên nét là tách đôi nét tại đó (vd tách để đổi một đoạn sang nét khuất). Chip "2 điểm" (mặc định): chạm 2 điểm trên cùng một nét, đoạn giữa bị bỏ (vd mở lỗ cửa trên line của file DXF). Nhớ kiểu lần trước (`sadcu-be`).
  - Có bắt điểm (đầu mút, giao, trung điểm…). Điểm bắt thuộc nét khác thì lấy chỗ gần ngón tay nhất trên nét đang bẻ. Rê chuột thấy nét sáng lên, sau điểm đầu thấy đoạn sắp bỏ nét đứt đỏ.
  - Sau điểm đầu: chạm lại đúng điểm đầu là tách đôi; chạm nét khác là bắt đầu lại ở nét đó; chạm chỗ trống, Esc, Ctrl+Z là bỏ điểm đầu.
  - Dùng cho line, polyline (cả cung, góc bo, chữ U), rectang, tròn, cung. Rectang thành polyline hở, tròn thành cung. Hình kín chạm 2 điểm thì bỏ khúc ngắn hơn; chip "Đổi phía bỏ" để bỏ khúc kia. Tròn không tách 1 điểm được (báo). Hình có hatch, hình khoá thì không bẻ, có báo.
  - Mỗi lần bẻ là một bước hoàn tác. Code ở `breakTool()`, `brkPlan()`, `brkAt()` trong `app.js` (dùng chung `trimPath`, `pathPiece`, `trimPiece` với Trim).
- **Stretch bằng khung** (nút Stretch cạnh Trim, phím S), như STRETCH của AutoCAD:
  - Kéo khung (tay, bút, chuột, hướng nào cũng được) cắt qua phần cần giãn, ví dụ nửa phải cụm tủ. Không cần chọn hình trước. Hình bị cắt qua tô nét đứt.
  - Điểm nằm trong khung dời theo, điểm ngoài khung đứng yên. Chạm điểm gốc rồi chạm điểm đến (có bắt điểm, khoá phương X, Y), hoặc ấn ở điểm gốc rồi kéo luôn tới điểm đến.
  - Gõ số: gõ khoảng dời rồi bấm mũi tên hướng (hoặc Enter, hướng theo con trỏ), gõ `300,200` để dời xiên. Không cần chạm điểm gốc.
  - Line, polyline: đầu, đỉnh nào trong khung thì dời (giữ bo góc, cung). Tường là polyline kín nên giãn theo.
  - Rectang: giãn theo cạnh thì vẫn là rectang (giữ bo góc, hatch). Kéo lệch một góc thì thành polyline kín.
  - Circle, arc: tâm trong khung thì dời cả hình. Chữ, leader: điểm chèn chữ trong khung thì dời chữ, mũi tên trong khung thì dời mũi tên.
  - Block (tủ, giường, cánh tủ…): điểm chèn trong khung thì dời nguyên block, không méo. Cửa, cửa sổ: khung cắt qua một bên khuôn thì đổi rộng cửa, bên kia đứng yên.
  - Dim: chân dim trong khung thì dời chân, số tự đổi. Chân dim ngoài khung mà gắn vào điểm của hình vừa giãn (trung điểm cạnh…) thì chạy theo nhờ dim liên kết.
  - Hình khoá, layer tắt thì không đụng. Mỗi lần giãn là một bước hoàn tác. Ctrl+Z khi đang dở lệnh là lùi một bước (điểm gốc, rồi khung).
  - Giãn xong vẫn ở lệnh, kéo khung tiếp được. Kết thúc: chạm chỗ trống khi chưa có khung, nút Xong, chuột phải, Space hoặc Esc.
  - Code ở `stretchTool()` và `stretchEnt()` trong `app.js`. Dim dùng chung `dimFeet()` với dim liên kết.
- **Explode (nút Rã, phím E khi đang chọn):**
  - Chọn một hay nhiều hình (chạm, kéo khung, Ctrl+A) rồi bấm Rã. Nút chỉ hiện khi trong vùng chọn có món rã được.
  - Block (cả cửa, đồ thư viện, block của tôi) rã một tầng ra nét gốc ngay tại chỗ; nét chi tiết (`m:1`) vào layer `NET-MANH`, nét còn lại theo layer của block. Cửa rã ra thì tường vẫn giữ lỗ khoét.
  - Polyline, rectang rã thành line và arc (góc bo thành arc). Hình có hatch thì bỏ hatch, có báo.
  - Dim chỉ rã khi vùng chọn toàn là dim (ra nét, gạch chéo, chữ số). Chọn lẫn lộn thì giữ nguyên dim để khỏi mất số tự đo.
  - Line, circle, arc, chữ, hình khoá thì để nguyên. Nét rã ra vẫn được chọn sẵn để Move, Join tiếp. Một lần rã là một bước hoàn tác.
  - Dim liên kết không gãy: chân dim đang nằm ở đầu mút, trung điểm của hình thì sau khi rã vẫn nằm đúng đầu mút, trung điểm của nét mới, dời nét là dim chạy theo.
  - Code ở `doExplode()`, `explodeEnt()` trong `app.js`.
- **Join (nút Nối, phím J khi đang chọn):**
  - Chọn nhiều line, arc, polyline hở rồi bấm Nối. Nét nào chạm đầu mút nhau (lệch dưới 0,5 ly, hay gặp ở file DXF người khác gửi) thì nối thành một polyline, giữ cung. Nhiều chuỗi rời thì ra nhiều polyline. Chuỗi khép lại thì thành polyline kín (layer TUONG thì tự hatch tường như vẽ tay).
  - Polyline mới lấy layer, màu, kiểu nét của nét đầu tiên trong chuỗi. Nét không nối được với ai thì để nguyên và vẫn được chọn.
  - Nút chỉ hiện khi có ít nhất 2 nét nối được. Hai line chưa chạm nhau thì vẫn dùng nút nối góc (fillet) trên vòng nút như cũ.
  - Code ở `doJoin()`, `joinPlan()` trong `app.js`, dùng chung `revV`, `catV` với tự nối.
- **Arc** (nút Arc cạnh Circle, phím A):
  - Ba cách, chọn bằng nút trên thanh nhắc (nhớ cách dùng lần trước):
    - **3 điểm** (mặc định, như AutoCAD): điểm đầu, một điểm trên cung, điểm cuối.
    - **Tâm**: tâm, điểm đầu (gõ R được, hướng theo con trỏ), điểm cuối (gõ góc ở tâm được). Rê theo chiều nào thì cung đi chiều đó, mặc định ngược kim đồng hồ; chạm tay không rê được thì có nút "Đảo chiều". Gõ góc âm là đi chiều ngược lại.
    - **2 đầu + R**: chạm hai đầu (hoặc kéo một phát từ đầu tới cuối), rồi kéo cho cung phồng ra và chạm, hoặc gõ R. Cung phồng về phía con trỏ; R âm là lấy cung lớn. Hợp với mặt bàn, quầy bar, tường cong.
  - Ấn rồi kéo một phát là có luôn hai điểm đầu. Có bắt điểm. Khoá phương X, Y và hít góc chỉ áp cho bán kính (cách Tâm) và dây cung (cách 2 đầu); các điểm của cung 3 điểm và điểm phồng thì tự do để khỏi bị kéo lệch.
  - Rê chuột là thấy cung xem trước kèm R và góc ở tâm. Ba điểm thẳng hàng thì báo, không tạo cung.
  - Vẽ xong vẫn ở lệnh, vẽ tiếp được. Ctrl+Z khi đang dở là lùi một điểm. Kết thúc: nút Xong, chuột phải, Space hoặc Esc.
  - Chọn cung có grip: tâm (dời cả cung), hai đầu (kéo một đầu thì đầu kia và điểm giữa đứng yên), điểm giữa (hai đầu đứng yên, cung phồng theo tay).
  - Cung vẽ ra là hình `arc` giống cung đọc từ DXF, nên dùng được ngay với Trim, Nối, Offset, Stretch, Rã, dim liên kết (dim gắn ở đầu, giữa, tâm cung chạy theo khi kéo grip), lưu DXF ra ARC.
  - Layer mặc định như line (NOI-THAT).
  - Code ở `arcTool()`, `arc3()`, `arcSER()` trong `app.js`; grip `ar-a`, `ar-b`, `ar-m` trong `gripApply()`.
- **Array (nút Mảng trên thanh lệnh khi đang chọn, phím N):**
  - Chọn hình (ghế, nan lam, bậc thang, ô gạch…) rồi bấm Mảng. Ba kiểu chọn bằng nút trên thanh nhắc, nhớ kiểu dùng lần trước:
    - **Lưới** (hàng cột): mặc định 4 cột × 1 hàng, cách nhau đúng bằng rộng, cao của hình (khít, hợp ô gạch, bậc thang).
    - **Tròn**: chạm tâm (bắt tâm bàn tròn, cột…), mặc định 6 bản quanh 360°. Gõ số bản, góc rải; "Xoay theo" thì bản quay mặt theo tâm (ghế quanh bàn), tắt thì chỉ dời. Có "Đảo chiều", "Đổi tâm".
    - **Theo đường**: chạm line, polyline, arc hoặc circle làm đường rải (bàn cong, ghế theo cung). "Chia đều" thì gõ số bản rải hết đường; tắt đi thì gõ khoảng cách. "Xoay theo" cho bản quay theo hướng đường. "Điểm gốc" để chọn điểm của hình nằm trên đường (mặc định là tâm khung bao hình).
  - Hiện xem trước ngay, đổi số là thấy liền. Chạm nút trên thanh nhắc (số cột, số hàng, khoảng cách…) để chọn ô cần gõ, rồi gõ số. Gõ `6,3` khi đang ở ô số cột là 6 cột 3 hàng; ở ô khoảng cách là cách cột 6, cách hàng 3. Gõ khoảng cách rồi bấm mũi tên hướng để rải sang trái, lên, xuống.
  - Kéo trên hình: nút vuông xanh là khoảng cách (tính từ tâm bản đầu, bắt điểm được nên ra đúng khoảng tâm tới tâm), tam giác hồng là thêm bớt bản (kéo qua bên kia hình là rải ngược lại). Mảng tròn: nút vuông là tâm, tam giác ở bản cuối là góc rải (hít theo bước góc xoay trong cài đặt). Kéo tay thì làm tròn 5 ly, bắt điểm thì lấy đúng.
  - **Chia đều** (Lưới): giữ số bản, gõ hoặc kéo tổng dài tính từ mép bản đầu tới mép bản cuối. Ví dụ 10 nan lam rộng 40 trong ô 3000: chọn nan, Mảng, Chia đều, gõ 10, chọn ô dài, gõ 3000.
  - Kết thúc là chốt mảng: chạm chỗ trống, nút Xong, Enter khi chưa gõ số, chuột phải, Space hoặc Esc. Nút "Huỷ" là bỏ. Ctrl+Z khi đang dở là lùi một bước (bỏ tâm, bỏ đường), lùi hết là huỷ lệnh.
  - Bản gốc là bản đầu tiên (kiểu Theo đường thì bản gốc được dời lên đường). Cả mảng được nhóm lại (chạm 1 bản là chọn cả mảng, dời cả dãy), cần sửa lẻ thì Bỏ nhóm. Không làm mảng liên kết như AutoCAD, sửa số thì Ctrl+Z rồi làm lại. Cả mảng là một bước hoàn tác.
  - Tối đa 1000 bản và 20.000 hình mỗi lần cho khỏi treo máy.
  - Code ở `arrayTool()`, `arrPathOf()` trong `app.js`.
- **Copy tăng số và đánh lại số** (kiểu LISP `C+` của ae CAD, làm 12/12/2026):
  - Không thêm nút trên thanh công cụ. Chọn chữ, tag, bóng số, ô tên phòng có số (P.01, T1, A-01, D1, 1a, Khu B…) thì thanh nhắc có chip "Copy tăng số" và "Đánh lại số". Máy tính bấm phím + cũng vào Copy tăng số.
  - **Copy tăng số:** chạm điểm gốc rồi chạm liên tiếp các chỗ đặt, mỗi bản số tự tăng (P.01 → P.02 → P.03). Rê chuột là thấy bản xem trước đã mang số mới, dòng nhắc ghi "bản này là P.04". Có bắt điểm, khoá phương như Copy thường; phím ↑ (chip "Xoay 90°") xoay bản đang cầm. Kết thúc: chuột phải, Space, Esc hoặc Xong. Mỗi bản là một bước hoàn tác.
  - Chọn nhiều món một lượt (ô tên phòng + tag + chữ D1) thì món nào có số cũng tăng cùng nhau. Nét, hình đi kèm thì copy như thường.
  - Trong lệnh Copy thường, chọn món có số thì có chip "Tăng số" bật tắt (nhớ lần trước, mặc định tắt). Chip "Bước +1": chạm rồi gõ bước (2, 10, -1…), nhớ lần trước. Bàn phím số không tự bật khi đang tăng số cho khỏi che bản vẽ trên điện thoại.
  - Cách tăng: lấy số cuối, hoặc chữ cái đứng riêng ở cuối (1a → 1b, Khu B → Khu C). Giữ số 0 đứng đầu (01 → 02, 009 → 010), giữ tiền tố, hậu tố (P., A-, WC-). Chữ in bỏ I, O như số trục, sau Z là AA. Chữ cái đứng sau số (1a, 3F) thì có chip "Tăng chữ" để đổi sang tăng số (1a → 2a).
  - Ô tên phòng tăng ô số phòng (ô giữa), tên phòng và m² giữ nguyên. Không tăng cao độ, cote, chữ dạng cao độ (+3.520), bóng lưới trục (lưới tự đánh số), khung callout, nhãn diện tích.
  - **Đánh lại số:** chạm lần lượt, hoặc vuốt một nét qua cả dãy (tay, bút, chuột), theo thứ tự mới. Cái đầu giữ số của nó, các cái sau tăng theo bước; chip "Gõ số đầu" để gõ số bắt đầu (01). Rê chuột lên một món là thấy số nó sẽ thành. Mỗi lần chạm hay một nét vuốt là một bước hoàn tác, Ctrl+Z trong lệnh lùi cả số đang đếm. Chạm chỗ trống, Xong, chuột phải, Space, Esc là xong. Hai ngón thu phóng không thoát lệnh (cả Copy).
  - Array: chọn món có số thì có chip "Tăng số" (nhớ lần trước), bản thứ k tăng k bước, lưới đánh theo hàng từ trái sang.
  - Tag, bóng mặt cắt đặt từ thư viện vẫn tự tăng như cũ, dùng chung cách tăng này (`tagInc()`).
  - Code ở `ctrIn()`, `ctrAdd()`, `numSlot()`, `numEdit()`, `renumTool()`, chip trong `xformTool()`, `arrayTool()`, `selTool()` trong `app.js`. Cài đặt lưu ở `sadcu-cinc` (`on`, `step`, `pref`).
- **Cao độ tự đọc số** (chip "Cao độ" trên thanh nhắc của Dim, phím Z, hoặc chọn "Cote cao độ" trong thư viện Ký hiệu):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang ghi cao độ, trong lệnh có chip "Dim" để quay lại.
  - **Tự đọc** (mặt đứng, mặt cắt): bản vẽ chưa có mốc thì chạm lần đầu là đặt mốc ±0.000 (nền, cốt sàn tầng 1). Mốc khác 0 thì gõ số trước khi chạm (chạm ô số để mở bàn phím, đặt mốc không tự bật bàn phím). Sau đó chạm lên mặt nền, sàn, mái: số tự ra theo chênh Y so với mốc, đổi ra mét, 3 số lẻ, có dấu (+3.520, -0.770, ±0.000). Rê chuột là thấy ký hiệu xem trước kèm số và nét gióng hồng về mốc. Có bắt điểm; chạm chỗ trống vẫn đặt được (cote hay đặt ra ngoài hình).
  - Nhiều hình vẽ trên một bản vẽ: chip "Mốc mới" rồi chạm để đặt thêm mốc. Cote mới theo mốc gần nhất lúc đặt, rồi giữ mốc đó (dời đi đâu vẫn theo mốc cũ). Đang hiện chữ "Mốc" hồng ở các mốc khi trong lệnh.
  - Dời, kéo grip, Stretch, Mirror cote hay mốc thì số tự đổi. Copy cả hình lẫn mốc thì cote bản copy theo mốc bản copy. Xoá mốc thì cote theo mốc còn lại gần nhất; không còn mốc nào thì giữ số cũ.
  - **Gõ tay** (mặt bằng, cốt sàn): gõ cao độ rồi chạm chỗ đặt, chạm tiếp là ghi tiếp số đó. Gõ `3.52` hay `-0.45` là mét, gõ `3520` (từ 100 trở lên) là mm. Nhớ kiểu dùng lần trước.
  - Kích đúp mốc là sửa cao độ mốc, mọi cote theo mốc đó tính lại. Kích đúp cote tự đọc rồi gõ số khác là cote đó thôi tự đọc, giữ số gõ tay.
  - Mỗi lần chạm là một bước hoàn tác. Kết thúc: Xong, chuột phải, Space hoặc Esc (đang chọn "Mốc mới" thì Esc là bỏ mốc mới trước).
  - Lưu DXF: mỗi cote là một block `SAD_COTE_<id>` (tam giác, nét, chữ TEXT, ±0.000 ghi là `\U+00B1`) chèn bằng INSERT ở layer của cote, AutoCAD mở thấy đúng số. Tham số ghi vào XDATA của INSERT (APPID `SADCU`, chuỗi `COTE:{u, th, s, mx, m, v, i, d}`: mốc có `m: 1`, cao độ `v`, id lúc lưu `i`; cote tự đọc có `d` là id mốc). Mở lại DXF (kể cả đã dời, xoay, lật trong CAD) thì cote vẫn sống: nối lại đúng mốc, dời là số tự đổi; mốc không còn thì theo mốc gần nhất (12/12/2026). Code ở `cotePack()`, `coteRelink()` (gọi trong `loadRead()`) trong `app.js`, đọc ở nhánh INSERT của `readDxf()`.
  - Code ở `levelTool()`, `levelFollow()` (chạy trong `afterChange()`), `fmtLv()`, `parseLv()` trong `app.js`. Cote là block `k: 'cote'`; mốc có `lv: { m: 1, v }` (v là cao độ mốc, mét), cote tự đọc có `lv: { id }` (id mốc), cote gõ tay không có `lv`. Kiểu lưu ở `sadcu-cote`.
- **Đếm block và bảng thống kê** (chip "Đếm block" trên thanh nhắc của Dim, phím P, hoặc "Bảng thống kê" trong thư viện Ký hiệu; kiểu `TKB` của LISP, làm 12/12/2026):
  - Không thêm nút trên thanh công cụ. Đang chọn hình có block thì thanh nhắc có chip "Đếm block" (đếm đúng các món đã chọn), phím P cũng vậy.
  - Kéo khung quanh vùng cần đếm (hoặc chạm 2 góc), hay chip "Cả bản vẽ". Block nào có điểm chèn trong khung thì đếm. Các món đã đếm tô xanh, dòng nhắc ghi "Đếm được N block, M loại".
  - Rê ra thấy bảng xem trước, chạm chỗ đặt (góc trên trái của bảng). Bảng nằm layer CHU, chữ cao 2,5 mm giấy, tên bảng 3,5 mm đậm.
  - Bảng có cột STT, Ký hiệu (hình thu nhỏ của block), Tên, Kích thước, SL và dòng Tổng cộng. Chip "Theo cỡ" (tách theo rộng×sâu; cửa, cửa sổ ghi rộng) và "Hình" (cột ký hiệu) bật tắt được, nhớ lần trước (`sadcu-tk`). Xếp theo nhóm thư viện rồi theo tên.
  - Đếm: block thư viện, cửa, cửa sổ, block của tôi. Không đếm ký hiệu, cote, thang, bóng trục, callout, chính bảng, món trên layer đang tắt.
  - **Bảng sống:** thêm, xoá, copy, đổi rộng cửa… là bảng tự đếm lại (`tkFollow()` trong `afterChange()`). Bảng nhớ vùng đếm (khung, cả bản vẽ, hay các món đã chọn). Chọn bảng thì thấy khung vùng đếm nét đứt xanh, có chip Theo cỡ, Hình, "Tên bảng" (hoặc chạm đúp bảng), "Chép số liệu", "Đếm vùng khác".
  - "Chép số liệu": chép bảng dạng cột cách tab, dán thẳng vào Excel, Zalo để báo giá.
  - File DXF, DWG người khác: block bị rã ra nét khi mở, nhưng mỗi nét nhớ tên block và lần chèn (`bn`, `bi`, `bk` số nét một block, ghi ở `readDxf()`), nên vẫn đếm được theo tên block của file (ghế, đèn…). Copy nguyên block thì số nét gấp lên, chia lại cho `bk` ra số bản. Block vô danh (`*U`, `*D`) bỏ qua. Cột kích thước ẩn khi không có cỡ.
  - Lưu DXF: bảng rã ra LINE và TEXT (tên bảng, tiêu đề cột đậm kiểu `SAD_DAM`), AutoCAD mở thấy đúng. Mở lại DXF thì bảng là nét, chữ thường, không tự đếm nữa. Rã (Explode) bảng cũng ra nét và chữ.
  - Code ở `tkTool()`, `tkCount()`, `tkLocal()`, `tkSym()`, `tkFollow()`, `tkSelChips()`, `tkCopy()` trong `app.js`. Bảng là block `k: 'bang-tk'`, `e.tk = { sc, cz, hn, tt, rows }`; `sc` là `{ all }`, `{ box: [x0, y0, x1, y1] }` hoặc `{ ids }`; mỗi dòng `{ n, z, c, id }` (id món mẫu để vẽ hình) hoặc `{ n, z, c, x: [tên block, lần chèn] }`.
- **Bảng kê lát sàn** (chip "Kê lát sàn" trên thanh nhắc của Dim, trong lệnh Đếm block, khi chọn hatch, hoặc chip "Bảng kê sàn" trong Hatch chạm vùng; Nam thêm 13/12/2026):
  - Vẫn giữ hatch, map như cũ (có chấm hướng lát), bảng tự sinh từ hatch trong nền. Không thêm nút trên thanh công cụ.
  - Kéo khung quanh các phòng (hoặc chạm 2 góc), chip "Cả bản vẽ", hoặc chọn hatch rồi bấm "Kê lát sàn". Rê ra thấy bảng xem trước, chạm chỗ đặt (góc trên trái). Bảng layer CHU, cùng kiểu bảng Đếm block.
  - Cột: STT, Mẫu (ô thu nhỏ có đúng mẫu hatch hoặc ảnh map), Phòng (khi bật "Theo phòng"), Vật liệu, Kích thước viên, Diện tích (m², 2 số lẻ, dấu phẩy), Số viên (+% hao hụt), dòng Tổng cộng m².
  - Kê: hatch chạm vùng (trừ SOLID, BTCT) và hình kín có mẫu gạch, ván, map; không lấy tường, cột. Mặc định gộp theo mẫu (to xếp trước). "Theo phòng": mỗi phòng một dòng, tên lấy từ ô tên phòng (tên + số) hoặc nhãn m² có tên nằm trong vùng, không có thì "Vùng 1, 2…".
  - Diện tích mặc định tính cả chỗ đồ đạc che (vẫn lát dưới đồ). Chip "Trừ đồ che" trừ đồ đạc nằm trên hatch (không trừ chữ, ký hiệu, ô tên phòng). Lỗ (đảo) trong hatch tự trừ.
  - Số viên = diện tích / diện tích một viên × (1 + hao hụt), làm tròn lên. Chip "Hao hụt 5%" chạm là đổi 0, 3, 5, 7, 10, 15%. Gạch lục giác tính theo diện tích viên lục giác; gạch cắt góc thì mỗi viên kèm một viên nhân. Vật liệu liền (cỏ, sỏi, bê tông, thảm…) chỉ có m², số viên là "-". Cỡ viên lấy từ `tileOf()` trong `hatch.js` (mẫu GACH_, SAN_, XC_, lục giác, cắt góc, map có `cell`/`base`), nhân `hs` nếu có.
  - Bảng sống như bảng thống kê: thêm, xoá, đổi mẫu hatch, dời đồ (khi trừ đồ che) là bảng tự kê lại. Chọn bảng có chip Theo phòng, Trừ đồ che, Hao hụt, Mẫu, Tên bảng (hoặc chạm đúp), "Chép số liệu" (cột cách tab, có cả mã mẫu, dán Excel, Zalo), "Kê vùng khác". Nhớ lần trước ở `sadcu-ls`.
  - Lưu DXF: bảng rã ra LINE, TEXT, ô mẫu ra HATCH đúng mẫu (map ra nét như hatch map).
  - Code ở `lsCount()`, `lsArea()`, `lsRoom()`, `lsLocal()`, `lsSelChips()`, `lsCopy()` trong `app.js`; dùng chung `tkTool({ ls: 1 })` (lệnh `lsb`), `tkFollow()`, block `bang-tk` với `e.tk.m = 'ls'`, `e.tk = { m, sc, tt, hn, gp, tr, hh, rows }`, mỗi dòng `{ k, hs, n, z, p, a (mm²), v }`. Ô mẫu là polyline kín `sw: 1` trong bảng, vẽ đúng màu ảnh (không nhuộm màu layer).
- **Lưới trục và bóng số** (chip "Lưới trục" trên thanh nhắc của Dim, phím G; kiểu `ax` của YQArch, `DGRID` của LISP):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang làm lưới, trong lệnh có chip "Dim" để quay lại.
  - Gõ chuỗi khoảng cách trục dọc rồi ↵ (ví dụ `4000,1600,3960,3650`), rồi chuỗi trục ngang rồi ↵. Một phương để trống thì ↵ luôn (hoặc chip "Bỏ qua"), lưới chỉ có một phương. Trên máy tính gõ `3600*3` (hay `3*3600`) là 3 nhịp 3600. Chip "Như lần trước" gõ lại chuỗi lần trước (lưu ở `sadcu-truc`).
  - Hai cách tạo mới, chọn bằng chip "Gõ khoảng" và "Theo khung" (nhớ cách dùng lần trước), thêm chip "Nhận trục cũ" (xem dưới):
    - **Gõ khoảng**: như trên.
    - **Theo khung** (kiểu 5D Plus, Nam chốt 12/12/2026): kéo khung bao cả mô hình (hoặc chạm 2 góc). Trong khung có cột thì trục tự đặt vào tâm cột (chip "Theo tâm cột (N)", cột thẳng hàng lệch dưới 100 gộp một trục). Không có cột, hay gõ số trục (`5,4` là 5 trục dọc, 4 trục ngang; gõ `5` là 5 mỗi phương) thì chia đều từ mép khung này tới mép kia, làm tròn 10 ly; chưa gõ thì tự lấy khoảng 4 m một nhịp. Thấy xem trước ngay, bấm Xong, ↵ hoặc chạm bản vẽ là đặt. Đặt xong kéo bóng số để dời từng trục vào đúng chỗ. Không tự bật bàn phím số (chạm ô số để gõ).
    - Cột là hình kín nhỏ (cạnh 100–1500, không dẹt quá 4 lần) nằm trong khung, có hatch hay tô đặc, hoặc layer, tên block có "cot", "cột", "col", "column". Bàn, ghế, cửa không tính.
  - Xong thì rê ra thấy lưới xem trước, chạm chỗ đặt giao trục đầu tiên (1/A, góc dưới trái), có bắt điểm. Đặt xong về lệnh chọn. Kết thúc giữa chừng: chuột phải, Space hoặc Esc. Ctrl+Z khi đang dở là lùi một bước gõ.
  - Trục dọc đánh 1, 2, 3 từ trái sang, trục ngang đánh A, B, C từ dưới lên (thứ tự tính theo chiều vẽ trục, nên xoay, dời cả lưới thì số giữ nguyên). Chữ bỏ I, O cho khỏi nhầm số 1, 0 (sau Z là AA, AB…). Chip "Đảo số", "Đảo chữ" đánh ngược chiều (mặt cắt đánh D, C, B, A từ trái). Chip "Đổi số, chữ" cho trục dọc đánh chữ, trục ngang đánh số.
  - Chip "Bóng 2 đầu": bóng ở cả hai đầu trục; tắt đi thì chỉ có bóng ở đầu dưới (trục dọc) và đầu trái (trục ngang). Chip "Dim trục": hàng khoảng cách trục và hàng tổng (chỉ 2 trục thì bỏ hàng tổng), ở phía có bóng.
  - Kích thước theo giấy, nhân tỷ lệ bản vẽ: bóng tròn đường kính 9mm, chữ 3,4mm; trục thò ra khỏi trục ngoài cùng 4 khoảng hàng (khoảng hàng 8mm), hàng dim trục ở 2 khoảng hàng, hàng tổng ở 3 khoảng hàng.
  - Mỗi trục là một line thật, layer NET-TRUC, nét gạch dài gạch ngắn (`center`). Bóng số layer SO-TRUC. Nên Move, Copy, Offset, Xoá, Stretch, Mirror, Xoay dùng như thường:
    - Kéo trục (grip, Move, Stretch) thì bóng chạy theo đầu trục, dim trục và dim tổng đổi số.
    - Kéo bóng số là kéo trục theo phương vuông góc (bóng to dễ chạm hơn nét mảnh trên điện thoại).
    - Offset hay Copy một trục là ra trục mới có bóng như trục bên cạnh; xoá trục thì bóng đi theo. Hai trường hợp đều tự đánh lại số và hàng dim trục tự dựng lại cho đủ nhịp.
    - Copy cả lưới (cùng một khoảng dời) thì bản copy là lưới riêng, đánh số riêng.
    - Xoá một dim trục thì để vậy, chỉ dựng lại hàng khi thêm, xoá, đổi thứ tự trục.
  - Chọn trục hay bóng số của một lưới thì thanh nhắc có chip "Đảo số" (hoặc "Đảo chữ") và "Bóng 2 đầu" để đổi sau khi đã đặt.
  - Kích đúp bóng số là gõ số riêng cho trục đó (1a, 2'…), các trục khác vẫn tự đánh số và không tính trục này. Xoá trắng là về tự đánh số. Copy trục có số riêng thì bản copy về tự đánh số.
  - Dim nhanh cả dãy: hàng Trục lấy đúng các nét trục của lưới (chân dim ở đầu trục, nên kéo trục là dim chạy theo), bỏ qua vòng bóng số.
  - Lưu DXF: trục ra LINE layer NET-TRUC kiểu nét SAD_CENTER; bóng số ra INSERT block `SAD_TRUC` (vòng tròn bán kính 1, chèn với tỷ lệ bằng bán kính bóng) có thuộc tính `SO_TRUC` mang số trục, AutoCAD kích đúp là sửa số. Dim trục là DIMENSION thường. Mở lại DXF SADCU lưu ra (có layer SO-TRUC) thì tự nhận lại thành lưới sống: số gõ tay, chiều đánh số, dim trục giữ nguyên.
  - **Nhận trục cũ** (chip trong lệnh Lưới trục, Nam chốt 12/12/2026): file DXF, DWG người khác vẽ hay lưới vẽ tay. Kéo khung qua các trục, hoặc chip "Cả bản vẽ". Trục là line dài (ít nhất 4 lần bán kính vòng) có vòng tròn ở đầu (circle hay polyline tròn, bán kính 50–3000, tâm nằm trên phương trục, cách đầu line tới 1,6 R) và trong vòng có chữ ngắn (tối đa 4 ký tự). Line giữ layer, kiểu nét cũ; vòng + chữ thành bóng số. Gom họ theo phương (lệch dưới 1°), họ gần đứng là trục dọc. Chữ hay số tự nhận theo chữ trong bóng, chiều đánh tự nhận; số không theo chuỗi (1a, số nhảy) thành số gõ tay. Dim thẳng có 2 chân nằm trên 2 trục kề nhau (hoặc trục đầu và cuối) thành dim trục. Một lần nhận là một bước hoàn tác. Code ở `gridAdopt()`.
  - Code ở `gridTool()`, `gridBuild()`, `gridMake()`, `gridCreate()`, `gridCols()` (tìm cột), `gridAdopt()` (nhận trục có sẵn, gọi cả trong `loadRead()`), `gridParse()`, `gridLead()` (chạy trước `dimFollow()`), `gridFollow()` (chạy sau), `gridSelChips()` trong `app.js`; bóng là ký hiệu `bong-truc` trong `ky-hieu.js`; ghi block ở `writeDxf()` (`opts.blocks`, hình `t: 'ins'`). Trục có `e.gr = { g, f: 'x' | 'y', c: 1 nếu đánh chữ, rv: 1 nếu đảo, s: số gõ tay }`, bóng có `e.gb = { id: id trục, e: 0 | 1 đầu a | b }`, dim trục có `e.gd = { g, f, r: 'tr' | 'tg', a, b: id 2 trục, o: chân dim lệch khỏi đường dim về phía lưới }` (chân dim do `gridFollow()` tính lại từ trục, không qua dim liên kết).
- **Tường theo trục** (phím W, chip "Tường" trên thanh nhắc của Line khi chưa vẽ, chip "Dựng tường" khi đang chọn trục; kiểu `ww` của YQArch, làm 12/12/2026):
  - Không thêm nút trên thanh công cụ. Nút Line sáng khi đang vẽ tường.
  - Ba cách: **kéo khung** qua lưới trục là dựng tường trên mọi đoạn trục (giữa 2 giao trục liền nhau) có trung điểm nằm trong khung; **chạm một trục** là dựng tường suốt trục đó (từ giao trục đầu tới giao trục cuối); **chạm lần lượt các giao trục** (vòng tím nhỏ ở mỗi giao trục, tự bắt) là vẽ tường theo đường đi, chạm lại điểm cuối, Xong, chuột phải, Space hoặc Esc là dựng, chạm lại điểm đầu hay chip "Đóng" là khép vòng. Chưa có lưới trục thì chạm theo điểm bắt bất kỳ (tâm tường).
  - Dày chọn bằng chip "110", "220", hoặc chạm ô số gõ dày khác (không tự bật bàn phím). Chip "Lệch Giữa / Trái / Phải": tâm tường đúng trục, hoặc tường nằm hẳn một bên trục theo chiều vẽ (trục đứng đi lên, trục ngang đi sang phải). Nhớ dày, lệch lần trước (`sadcu-tuong`).
  - Góc L, chữ T, chữ thập tự liền: mỗi đoạn kéo tới mặt xa của tường gặp nó ở nút rồi gộp cả nhóm thành một khối. Dày khác nhau vẫn liền (tường 220 bao ngoài, 110 ngăn trong). Tường mới chạm tường theo trục cũ thì gộp chung một nhóm; đoạn trùng đoạn cũ thì lấy dày, lệch mới (chạm lại trục với dày khác là đổi dày).
  - Tường vẫn là polyline kín layer TUONG hatch ANSI31 như tường vẽ tay, nên cửa, cửa sổ tự bắt và tự khoét, dim nhanh cả dãy, đo m², Stretch dùng như cũ. Phòng khép kín thì lỗ phòng ghép vào vòng ngoài bằng **đường nối ẩn** (2 cạnh đi ngược nhau, không vẽ nét, hatch chẵn lẻ tự triệt), nên trong phòng không bị hatch và không có vết nét ngang tường. Gộp, Cắt hình có hatch ra lỗ cũng ghép như vậy.
  - **Bám trục:** kéo trục (grip, Move, Stretch, kéo bóng số) thì cả nhóm tường dựng lại theo trục mới; cửa, cửa sổ chạy theo đoạn tường (giữ khoảng cách tới đầu đoạn gần hơn) và khoét lại; dim có chân nằm trên mặt tường (hàng chi tiết của dim nhanh) chạy theo, số đổi; dim trục đổi như cũ. Dời cả trục lẫn tường một lượt thì để nguyên.
  - Tự sửa tường (Move, grip, Stretch riêng tường) thì nhóm đó thôi bám trục cho khỏi mất phần sửa. Copy tường thì bản copy là tường thường. Xoá trục thì tường ở đó thôi bám trục.
  - Chọn tường theo trục: thanh nhắc có "110", "220" (đổi dày cả nhóm, cửa vẫn áp mặt tường) và "Thôi bám trục".
  - Lưu DXF: nét tường ra các vòng LWPOLYLINE riêng (vòng ngoài, vòng phòng) cho AutoCAD khỏi thấy vết, HATCH một vòng có đường nối ẩn; mở lại DXF thì ghép về một hình như lúc vẽ. Liên kết bám trục chưa lưu trong DXF (mở lại là tường thường).
  - Mỗi lần dựng là một bước hoàn tác.
  - Code ở `wallAxTool()`, `waNodes()`, `waAxisSegs()`, `waGeo()`, `wallMake()`, `wallRegen()`, `waDoors()`, `wallFollow()` (chạy trong `afterChange()` sau `gridLead()`, trước `dimFollow()`), `wallSelChips()` trong `app.js`; đường nối ẩn ở `twinIdx()`, `splitRings()`, `bridgeHoles()` trong `hinh.js` (cạnh đôi có `tw: 1`, `pathSegs()` bỏ qua); ghép lỗ khi Gộp ở `toEnts()` trong `khoi.js`. Tường có `e.wt = { g: nhóm, s: [{ p, q, t, o }] }`, mốc `{ a, b }` là giao 2 trục (id), `{ p: [x, y] }` là điểm cố định; `o` là tâm tường lệch khỏi trục, dương về bên trái chiều p→q.
- **Tường bằng hình chữ nhật, tự gộp** (chip "Chữ nhật" trong lệnh tường, phím W; Nam chốt 13/12/2026 theo ảnh các hình chữ nhật chồng nhau):
  - Không thêm nút. Trong lệnh tường (chip "Tường" của Line, phím W) có chip "Chữ nhật"; trong Chữ nhật có chip "Theo trục" để quay lại. Nhớ cách dùng lần trước (`WA.m` trong `sadcu-tuong`), nút Line vẫn sáng.
  - Kéo một phát hoặc chạm 2 góc ra hình chữ nhật (có bắt điểm), hoặc chạm góc rồi gõ `rộng,cao` (gõ một số thì cao lấy dày tường đang chọn). Hình mới chạm cạnh hay chồng lên tường có sẵn (layer TUONG, tường hatch) thì tự hoà trộn: nét giao bên trong mất, cạnh thẳng hàng nối thành một nét (góc L, chữ T, chữ thập, tường đâm xuyên). Rê, kéo là thấy đường bao sau gộp nét đứt, tường cũ bị gộp tạm ẩn.
  - Chip "Gộp hình có sẵn": chạm từng hình (chạm vào lòng hình cũng được, vì tường mỏng khó chạm trúng nét), hoặc kéo khung (trái sang phải bao kín, phải sang trái chạm là chọn), thấy đường bao sau gộp, bấm "Gộp thành tường (N)". Dùng cho các hình chữ nhật đã vẽ bằng Rectang. Hình không chọn (giường, bàn) để nguyên.
  - Kết quả là polyline kín layer TUONG hatch ANSI31 như tường vẽ tay (kéo đỉnh, bo góc, Stretch, cửa tự khoét, dim nhanh, đo m², DXF dùng như cũ). Phòng khép kín thì lỗ phòng ghép bằng đường nối ẩn như tường theo trục. Giữ id tường to nhất cho dim liên kết còn bám. Hình mới lấp lỗ cửa thì cửa khoét lại. Tường theo trục bị gộp thì thành tường thường.
  - Mỗi lần gộp là một bước hoàn tác. Kết thúc: Xong, chuột phải, Space hoặc Esc. Không tự bật bàn phím số.
  - Cách vào lệnh (Nam chốt 13/12/2026 vì khó tìm): lệnh Rectang có chip "Tường tự gộp"; lệnh tường (chip "Tường" của Line, phím W) có chip "Chữ nhật".
  - Chọn từ 3 hình kín trở lên chạm, chồng nhau (kéo khung, Ctrl+A) thì nút Gộp trên hình và nút Gộp trên thanh lệnh gộp cả lượt (trước chỉ gộp 2 hình). Có hình là tường thì ra tường (TUONG, hatch), không thì giữ thuộc tính hình chọn cuối. Code ở `multiUnionOk()`, `unionSel()`.
  - **Nét ốp, len theo cạnh tường** (Nam chốt 13/12/2026): offset cả khối tường không có nghĩa, nên chọn tường rồi bấm nút Offset trên hình là vào chọn cạnh: chạm từng cạnh (chạm lại là bỏ), hoặc kéo khung (trái sang phải bao kín cạnh mới lấy, phải sang trái chạm tới đâu lấy tới đó). Chưa chọn cạnh thì không offset cả tường, không bật bàn phím số. Chọn xong thì kéo, gõ số, Hai phía như offset thường; các cạnh liền nhau ra một polyline hở layer NET-MANH. Chip "Bỏ chọn cạnh". Đường nối ẩn của phòng không chọn được. Code trong `offsetTool()` (`wallE`, `boxPick`).
  - **Offset nhiều nét, cạnh một lần** (Nam chốt 13/12/2026): chip "Chọn nhiều" trên dòng nhắc Offset (nhớ lần trước, `sadcu-offm`), hoặc giữ Ctrl (Shift, Cmd) khi bấm trên máy tính. Chạm nét là thêm, chạm lại là bỏ; hình kín (tường, rectang, polyline kín) thì thêm đúng cạnh đang chạm, được gom cạnh của nhiều tường khác nhau. Chạm chỗ trống là chọn phía offset (hoặc gõ số rồi chạm phía). Đang Chọn nhiều thì không tự bật bàn phím số. Cạnh, line, polyline hở liền đầu nhau nối thành một polyline nên góc offset ra gọn như AutoCAD; tường vẽ rời (chữ L, chữ T) mà đầu cạnh này nằm giữa cạnh kia thì cắt phần cạnh lấn vào tường kia rồi nối góc. Chip "Bỏ chọn". Code trong `offsetTool()` (`togPick`, `chainPcs`, `tJoin`).
  - Code ở `wallRectTool()`, `wallMerge()`, `wrTouch()` trong `app.js`; gộp nhiều hình một lượt ở `unionAll()`, `overlapArea()` trong `khoi.js`.
- **Cột tự chia tường** (phím O khi chưa chọn gì, chip "Cột" trong Rectang, lệnh tường, Lưới trục, chip "Đặt cột" khi chọn trục; Nam chốt 13/12/2026):
  - Không thêm nút trên thanh công cụ. Nút Rectang sáng khi đang đặt cột.
  - Chip "Vuông, chữ nhật" / "Tròn", chip cỡ hay dùng (220x220, 220x300, 300x300; Ø250, Ø300, Ø400), hoặc gõ cỡ: `220x300`, `220.300`, `220,300`, `220*300`, gõ một số là cột vuông (chế độ Tròn thì là Ø). Rộng theo X, cao theo Y như Rectang; ↑ hoặc chip "Xoay 90°" xoay cột đang cầm. Nhớ cỡ lần trước (`sadcu-cot`). Không tự bật bàn phím số.
  - Chạm chỗ đặt: gần giao trục thì cột hít vào tâm giao trục (vòng tím nhỏ); rê vào tường thì cột hít vào giữa tường (nhãn "giữa tường"); còn lại theo điểm bắt. Đặt xong vẫn ở lệnh, đặt tiếp được. Kéo khung là đặt cột ở mọi giao trục trong khung (giao đã có cột thì bỏ qua). Kết thúc: Xong, chuột phải, Space hoặc Esc.
  - **Biến hình có sẵn thành cột:** chọn rectang, hình tròn, polyline kín (không phải tường) thì thanh nhắc có chip "Thành cột" (chọn nhiều là biến cả lượt); hoặc trong lệnh Cột bấm chip "Biến hình có sẵn" rồi chạm từng hình, hoặc kéo khung.
  - Cột là hình kín layer COT hatch `BTCT` (nét chéo từng cặp sát nhau rồi khoảng hở + tam giác, chấm sỏi kiểu AR-CONC, đúng mẫu Nam gửi), hatch thu 1/4 (`hs: 0.25`) để trong cột thấy đủ vài cặp nét. Kéo grip, Move, Copy, Xoay, Mirror, Stretch, đổi hatch, −/+ to nhỏ dùng như hình thường. Chạm vào lòng cột là chọn (cột nhỏ khó chạm trúng nét). Lưới trục "Theo tâm cột" nhận cột này.
  - **Tự chia tường** như cửa thả vào tường: cột chồng lên tường (layer TUONG, tường hatch ANSI31, cả tường theo trục và tường gộp chữ nhật) thì tường bị cắt thành các đoạn độc lập hai bên cột, đoạn to nhất giữ id cho dim liên kết. Dời cột thì chỗ cũ liền lại, chỗ mới tự chia; xoá cột thì tường liền lại; Ctrl+Z về như cũ. Tường theo trục dựng lại (kéo trục, đổi dày), tường chữ nhật vẽ đè lên cột, cột copy sang tường khác: đều tự chia lại. Dời cả cột lẫn tường một lượt thì để nguyên.
  - Tường phải đứt hẳn (Nam báo 13/12/2026: cột vừa khít tường mà lệch số lẻ thì còn dải tường mỏng dọc mép cột nối 2 đoạn làm một): mép cột nằm sát mặt tường (lệch dưới 6 ly, cả tường dày 225 cột 220) thì dao cắt đẩy ra ngoài mặt tường 0,1 ly (`colCutter()`), nên luôn ra 2 đoạn riêng.
  - Cột đặt ở giao trục bám trục: kéo trục (grip, Move, Stretch, kéo bóng số) thì cột chạy theo, tường theo trục dựng lại rồi chia đúng chỗ cột mới. Tự dời cột ra khỏi giao trục thì thôi bám.
  - Lưu DXF: cột ra LWPOLYLINE (CIRCLE) layer COT + HATCH mẫu BTCT đúng tên. Mở lại DXF thì hình kín layer COT vẫn là cột (dời là tự chia tường), nhưng phần tường cột từng chiếm chưa lưu trong DXF nên dời cột cũ thì chỗ cũ chưa tự liền.
  - Code ở `colTool()`, `colFollow()` (chạy trong `afterChange()` ngay sau `wallFollow()`), `colAxFollow()`, `colCut()`, `colHeal()`, `colConvert()`, `isCol()` trong `app.js`. Cột có `e.col = 1`, `e.cax = { a, b }` (id 2 trục), `e.cw` là phần tường bị cột chiếm, ghi theo toạ độ riêng của cột (`colFrame()`) nên dời, xoay cột vẫn đúng. `wallAt()` (cửa bắt tường) và `healWall()` bỏ qua cột.
- **Callout trích chi tiết** (chip "Chi tiết" trên thanh nhắc của Dim, phím B, hoặc thư viện Ký hiệu → "Callout chi tiết"; Nam chốt 12/12/2026 theo ảnh "Chi tiết sảnh S1-3 TL 1/50"):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang trong lệnh, có chip "Dim" để quay lại.
  - Bước 1: kéo khung quanh vùng cần trích (hoặc chạm 2 góc). Chip kiểu khung "Chữ nhật", "Bo góc" (mặc định, bo 15% cạnh ngắn), "Tròn" (kéo từ tâm ra). Chip "TL 1/50" chạm là đổi tỷ lệ bản trích (chỉ các tỷ lệ lớn hơn tỷ lệ bản vẽ: 1/50, 1/25, 1/20, 1/10…; mặc định gần một nửa tỷ lệ bản vẽ, nhớ lần trước). Chip "Số 2/-" gõ số chi tiết / số tờ (`2/KT-05`); số chi tiết tự tăng, số tờ nhớ lần trước.
  - Bước 2: chạm chỗ đặt bóng số (bóng tròn chia đôi, số trên, tờ dưới), nét dẫn tự nối từ mép khung gần nhất ra bóng.
  - Bước 3: rê ra thấy bản trích xem trước (trên điện thoại ấn rồi kéo), chạm là đặt. Tiêu đề "CHI TIẾT …" kèm bóng số và "TL 1/50" tự đặt dưới bản trích, ô gõ tên bật lên luôn (gõ "SẢNH S1-3" là ra "CHI TIẾT SẢNH S1-3").
  - Đặt xong vẫn ở lệnh, trích tiếp được. Ctrl+Z khi đang dở là lùi một bước. Kết thúc: Xong, chuột phải, Space hoặc Esc (đang dở thì Esc là bỏ khung đang kéo).
  - **Bản trích sống theo bản gốc:** là nét của bản gốc cắt gọn theo khung (cả cung, hình tròn, nét trong block, cửa) phóng lên đúng tỷ lệ, giữ layer, màu, nét dày, kiểu nét; hatch (tường, cột) cắt theo khung, mật độ hatch, nét đứt vẫn như các hình khác trên giấy. Sửa bản gốc (dời tường, kéo grip, thêm, xoá) là bản trích vẽ lại. Bản trích lấy cả chữ, ghi chú (leader), dim, ký hiệu (cote, tag, bóng số) của bản gốc nằm trong khung (Nam chốt 12/12/2026, `ctAnn()`): chữ có điểm đặt trong khung (leader tính theo mũi tên) dời theo vị trí phóng, cỡ chữ giữ nguyên nên in ra đọc được như bản gốc, vai leader giữ dài; dim có mọi chân nằm trong khung thì chân phóng theo, đường dim giữ khoảng cách tới vật như bản gốc, số ghi kích thước thật; dim chỉ một chân trong khung thì bỏ. Không lấy tiêu đề, khung callout, mặt cắt bốn hướng, chữ, dim đang nằm trên bản trích khác. Các thứ này là hình con của bản trích, sửa ở bản gốc là bản trích đổi theo; không bắt điểm, không cắt nét. Chọn bản trích có chip `Chữ, dim gốc` bật tắt (tắt thì chỉ còn nét hình, để ghi chú riêng). Xuất DXF: dim ghi đè số thật, ký hiệu rã ra nét. Viền bản trích nét đứt theo kiểu khung, layer CHI-TIET.
  - Chọn khung trên bản gốc: kéo 4 góc là nới, thu vùng trích (bóng số đứng yên); kéo bóng số; chip kiểu khung, "Sửa số". Khung dời, nới thì bản trích dời theo để nét đứng yên, chỉ viền nở ra, thu vào (dim đã ghi trên bản trích không lệch). Kích đúp bóng số là sửa số, tờ. Tiêu đề tự theo số, tờ của khung.
  - Chọn bản trích (chạm viền nét đứt hay nét bên trong, không phải tiêu đề): chip TL để đổi tỷ lệ. Đổi TL thì bản trích giãn từ góc trên trái (nở sang phải, xuống dưới cho khỏi đè bản gốc), dim, chữ, leader, tag nằm trên bản trích chạy theo (Nam chốt 12/12/2026): chân dim vẫn đúng điểm, đường dim giữ khoảng cách tới vật như cũ, chữ giữ cỡ, số vẫn là số thật; tiêu đề giữ khoảng cách tới mép dưới. Một lần đổi là một bước hoàn tác (`ctRescale()`). Khung trích chỉ bắt chọn ở viền nét đứt, leader và bóng số; chạm vào trong khung là chọn vật gốc (cửa, tường…) để sửa, bản trích tự cập nhật theo (`hitEnt()`, Nam chốt 12/12/2026). Chip `TL khác…` cho gõ tỷ lệ bất kỳ (`15`, `1/15`, `1:15`), to hay nhỏ hơn tỷ lệ bản vẽ đều được, và có ở cả lúc đang đặt Callout; tỷ lệ gõ tay được nhớ cho lần sau và hiện thêm thành chip (`ctAskSc()`). Scale bản trích bằng lệnh Scale cũng đổi tỷ lệ phóng nhưng không kéo dim theo. Dời, copy, xoá như block. Rã ra thì thành nét thường giữ layer gốc.
  - **Dim trên bản trích ghi số thật:** dim (thẳng, bán kính, đường kính) có chân nằm trong bản trích thì số chia cho hệ số phóng (bản trích TL 1/50 của bản 1/100 thì nét dài 200 ghi 100). Bắt điểm được trên nét bản trích, nên dim là dim liên kết: sửa bản gốc là dim chạy theo, số đổi. Dời dim ra ngoài là về số thường.
  - Ký hiệu tag (tag thoi…) và bóng mặt cắt, mặt đứng (`tag-*`, `mc-*`) trong thư viện: đặt liên tiếp, số tự tăng (01, 02… hoặc A, B… bỏ I, O), tiếp theo số của cái đặt gần nhất; chuột phải, Space, Esc là xong.
  - Lưu DXF: bản trích rã ra nét thường (LINE, ARC, CIRCLE) theo layer gốc, hatch ra HATCH không viền; khung, bóng, tiêu đề ra nét và chữ; dim trên bản trích ghi chữ số thật (đè số). Mở lại DXF thì không còn liên kết sống.
  - Code ở `calloutTool()`, `ctLocal()` (nét bản trích, đăng ký bằng `setGeo('ct-xem')`), `ctClip()`, `ctLead()` (chạy trước `dimFollow()`), `ctTail()` (tiêu đề, `ds` của dim), `ctSelChips()`, `tagNext()` trong `app.js`; khung là ký hiệu `ct-khung` trong `ky-hieu.js`, hatch cắt bằng `clipRings()` trong `khoi.js`. Khung `{ t: 'blk', k: 'ct-khung', p: tâm vùng, s: 'số|tờ', ct: { w, h, sh: 'r' | 'b' | 'c', b: tâm bóng so với p } }`; bản trích `{ t: 'blk', k: 'ct-xem', p, L: 'CHI-TIET', ct: { id: id khung, c, w, h, sh, f } }`; tiêu đề là `ten-chi-tiet` có `ctl` = id bản trích; dim có `ds` = 1/f; hình con chỉ có hatch có `ho: 1` (không vẽ viền).
- **Đám mây ghi chú** (chip "Đám mây" trên thanh nhắc của Dim, phím U, hoặc thư viện Ký hiệu → "Đám mây ghi chú"; như REVCLOUD của AutoCAD, làm 12/12/2026):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang trong lệnh, có chip "Dim" để quay lại.
  - Ba cách, chip "Chữ nhật", "Vẽ tay", "Chọn hình" (nhớ cách dùng lần trước, lưu ở `sadcu-may`):
    - **Chữ nhật:** kéo khung (hoặc chạm 2 góc), có bắt điểm.
    - **Vẽ tay:** vuốt ngón tay, bút hoặc kéo chuột vòng quanh chỗ cần ghi chú, thả ra là tự khép (hợp iPad). Nét vuốt được làm gọn rồi rải cung đều theo cả đường.
    - **Chọn hình:** chạm polyline, rectang, circle, line, arc thì hình đó thành đám mây (hình gốc mất, như chọn Object của AutoCAD). Line, arc, polyline hở thì ra đám mây hở.
  - Chip "Cung 8mm": dài mỗi cung theo giấy (5, 8, 12, 16 mm, nhân tỷ lệ bản vẽ). Gõ số trên bàn phím số: dưới 50 là mm giấy, từ 50 trở lên là mm thật. Không tự bật bàn phím số.
  - Cung luôn lồi ra ngoài (kể cả vẽ tay theo chiều nào). Chip "Đảo cung" là cung lõm vào. Chữ nhật, hình có góc thì rải cung theo từng cạnh cho đỉnh cung rơi đúng góc.
  - Chip "Δ1" (bật sẵn): đặt xong đám mây là tự đặt tam giác revision có số ở ngoài góc trên phải (ký hiệu `tag-rev`, kéo đi được). Chạm chip để gõ số khác (Δ2, A…), xoá trắng là tắt; chạm "Δ" là bật lại. Số mặc định theo tam giác đặt gần nhất trong bản vẽ (các đám mây cùng một lần sửa ghi cùng số).
  - Chip "Ghi chú" (bật sẵn): đặt xong thì chạm chỗ ghi chú, leader tự nối từ điểm gần nhất trên đám mây ra, vai ngang về phía chạm, rồi gõ chữ (chữ leader thường, nhiều dòng, sửa như leader). Chip "Bỏ qua" hoặc chạm sát đám mây là thôi.
  - Đám mây layer GHI-CHU (màu đỏ, 0.18). Đặt xong vẫn ở lệnh, vẽ tiếp được. Mỗi đám mây (kèm Δ) là một bước hoàn tác, ghi chú là một bước riêng. Kết thúc: Xong, chuột phải, Space hoặc Esc (đang chờ ghi chú thì Esc là bỏ ghi chú). Cách Vẽ tay, Chọn hình: chạm chỗ trống khi chưa vẽ cái nào cũng là thoát.
  - **Sửa:** chọn đám mây thì nút kéo nằm trên đường gốc, không phải trên từng cung: chữ nhật có 4 góc (góc đối diện đứng yên, vẫn là chữ nhật) và 4 cạnh; tròn có tâm và 4 nút bán kính; hình khác có các đỉnh (vẽ tay quá 80 đỉnh thì không hiện nút). Kéo là cung tự chia lại. Thanh nhắc có "Cung …mm" (đổi dài cung), "Đảo cung", "Thêm Δ" (khi chưa có Δ gần đó).
  - Move, Copy, Xoay, Mirror, Scale (cung to theo), Stretch (đỉnh gốc trong khung thì dời, cung chia lại) giữ đám mây sống. Trim, bo góc, Rã… sửa thẳng vào nét thì đám mây thành polyline thường.
  - **Lưu DXF:** đám mây là LWPOLYLINE có bulge, mở AutoCAD thấy y vậy. Đường gốc ghi vào XDATA (APPID `SADCU`, chuỗi `MAY:{…}` chia khúc 240 ký tự), mở lại SADCU vẫn kéo nút được.
  - Code ở `cloudTool()`, `cloudOf()`, `clDelta()`, `cloudGrip()`, `cloudSelChips()` trong `app.js`; hình học `cloudVerts()`, `isCloud()`, `cloudXf()` trong `hinh.js` (đám mây là `t: 'pl'` có `rv = { b, cl, L, iv, rc, ci, f }`; `isCloud()` kiểm nét còn khớp đường gốc). Ghi đọc XDATA ở `dxf.js`.
- **Tam cấp và cầu thang tự chia bậc** (thư viện → nhóm "Cửa, thang" → Tam cấp hoặc Cầu thang, phím H; kiểu `HJ` của YQArch, Nam chốt 12/12/2026):
  - Không thêm nút trên thanh công cụ. Mọi thứ nằm trên thanh nhắc của lệnh: chip kiểu (Tam cấp, 1 vế, Chữ L, Chữ U), "Mặt cắt", các ô số, "Xoay 90°", "Kèm dim", "Đổi bên" (L, U), Xong.
  - Ô số trên thanh nhắc: Chênh, Rộng bậc, Cao bậc, Số bậc, Rộng vế, Vế 1 (L, U), Chiếu nghỉ (U), Đáy (cao độ đáy). Chạm ô nào thì bàn phím số bật lên gõ ô đó, gõ xong ↵ là cất bàn phím (không tự bật bàn phím cho khỏi che bản vẽ). Ở ô Chênh gõ `770,350` là chênh cao 770, rộng bậc 350. Gõ 0 ở ô Số bậc hay Cao bậc là về tự chia.
  - **Tự chia:** giữ rộng bậc b, chọn số bậc n để bậc không cao quá 180 và 2h + b gần 620 nhất (trong khoảng 600–640). Ví dụ chênh 770, bậc 350 ra 6 bậc × 128,3 (2h+b 607); thang 3300, bậc 280 ra 19 bậc × 173,7. Gõ số bậc hay cao bậc mong muốn thì theo số gõ (gõ 4 bậc ra 4 × 192,5), thanh nhắc báo đỏ khi bậc cao quá 180 hoặc 2h+b ra ngoài 600–640, vẫn cho đặt.
  - n là số cổ bậc. Mặt bằng có n − 1 mặt bậc, mặt bậc trên cùng là sàn (sảnh). Thang L, U: vế 1 lấy nửa số bậc (làm tròn lên), chiếu nghỉ tính như một mặt bậc.
  - Nhớ thông số từng kiểu lần trước (`sadcu-thang`). Tam cấp mặc định 770, bậc 350, rộng 1500, đỉnh ở ±0.000 (đáy tự là −chênh cao). Thang mặc định 3300, bậc 280, rộng vế 1100, đáy ±0.000; U chiếu nghỉ 1200, khe giữa 2 vế 100; L chiếu nghỉ vuông bằng rộng vế.
  - **Mặt bằng:** các nét bậc, 2 cạnh vế, đường đi lên nét mảnh (chấm ở đầu, mũi tên đặc ở cuối), chữ "LÊN" cạnh chấm đầu. Thang mới vẽ mũi tên đầu tam giác rỗng như 5D, không chấm (`st.ar = 'r'`; thang cũ không có `ar` giữ chấm + mũi đặc). Chip "Mũi rỗng" bật tắt kiểu đầu (nhớ lần trước), chip "Xuống" (`st.dn`) đổi chiều: mũi tên chỉ xuống chân thang, chữ "XUỐNG" cạnh đầu trên; có cả khi đặt lẫn khi chọn thang, lưu trong XDATA DXF (Nam chốt 13/12/2026). Thang (không phải tam cấp) có nét cắt chữ Z ở cao khoảng 1,2 m. Chữ U: vế 2 đi ngược về bên phải, chữ L: vế 2 rẽ phải; "Đổi bên" là rẽ trái.
  - **Mặt cắt chi tiết** (Nam chốt 12/12/2026 theo mẫu "Chi tiết bậc thang điển hình": bản vẽ phải dùng được, không chỉ răng cưa): răng cưa ngoài là mặt hoàn thiện đúng h, b. Từ ngoài vào: tấm ốp mặt bậc dày 30, mũi bậc bo tròn nhô ra 15 so với mặt cổ bậc; cổ bậc ốp đá dày 15; dưới lớp ốp là vữa XM 15 (hatch AR-SAND) trên cả mặt bậc và cổ bậc (chip "Ốp 30/15/15", gõ `30,15,15` = ốp mặt, ốp cổ, vữa). Kiểu ốp mặt bậc chọn bằng chip (Nam thêm 12/12/2026): "Ốp mũi bo" (ốp 30, cổ 15, mũi nửa tròn), "Đá 20 vát" (đá tự nhiên mặt 20, cổ 20, mũi mài vát 5 cả cạnh trên và dưới), "Đá 20 R5" (đá tự nhiên 20, mũi mài tròn R5 cả cạnh trên và dưới); chạm chip là đổi luôn dày ốp mặt, cổ theo kiểu, vẫn sửa tay bằng chip "Ốp" được, kiểu ốp được nhớ cho lần sau và lưu trong DXF. Tiếp theo là bậc xây gạch (tam giác hatch ANSI31) trên bản thang BTCT dày 100 (chip "Bản 100", hatch AR-CONC) song song đường dốc, bản liền với chiếu nghỉ hoặc sàn trên, chân bản có gót tựa sàn dưới; đáy bản trát vữa 15. Tam cấp: lót bê tông dày 100, thân xây gạch, vữa, ốp mặt và cổ bậc, lấn lên sảnh 300. Chữ U: vế 1 và chiếu nghỉ cắt chi tiết, vế 2 nhìn thấy (mặt hoàn thiện + mặt dưới bản). Chữ L: vế 1 và chiếu nghỉ cắt chi tiết, vế 2 thấy thành các vạch ngang.
  - Đặt: chạm chỗ đặt giữa mép bậc đầu (mặt cắt là chân bậc đầu), có bắt điểm. Ấn rồi kéo là xoay hướng đi lên (hít theo bước xoay trong cài đặt); mặt cắt kéo sang trái là thang lên bên trái. Đặt xong vẫn ở lệnh, đặt tiếp được. Kết thúc: Xong, ↵ khi chưa gõ số, chuột phải, Space hoặc Esc.
  - **Kèm dim** (bật sẵn, nhớ lần trước): mặt bằng có dim dài vế ghi `5×350=1750` và dim rộng vế; L, U thêm dim vế 2. Mặt cắt có dim chênh cao `6×128,3=770` và dim dài vế. Chân dim nằm ở điểm mốc của thang nên là dim liên kết; số `n×b=tổng` tự tính lại khi chia lại bậc. Thang bị xoá, rã thì dim về số tự đo.
  - **Đối tượng có tham số:** chọn thang có các nút kéo: vuông xanh ở đầu vế (kéo dài, ngắn là đổi rộng bậc tròn 10, tự chia lại số bậc), thoi hồng ở cạnh vế (rộng vế), tròn hồng ở chỗ hết vế 1 (L, U: dời số bậc giữa 2 vế), thoi hồng ở mép chiếu nghỉ (U). Mặt cắt có nút ở đỉnh để kéo chênh cao. Thanh nhắc khi chọn có "Sửa số", "Mặt cắt" (đổi qua lại mặt bằng, mặt cắt), "Đổi bên". Kích đúp thang là vào sửa số (không phải sửa block): đổi số, đổi kiểu là thang vẽ lại ngay, mỗi lần đổi một bước hoàn tác; đổi kiểu khi sửa thì giữ chênh cao, rộng bậc, rộng vế. Chạm chỗ trống là xong.
  - Move, Copy, Xoay, Mirror, Stretch (điểm chèn trong khung), Rã (ra nét thường) dùng như block. Dim liên kết theo các điểm mốc cố định (góc vế, giữa mép bậc đầu, đầu vế, góc chiếu nghỉ) nên chia lại bậc dim vẫn chạy theo.
  - **Cao độ để lên 3D:** thang giữ cao độ đáy (`z0`, mét) và chênh cao, thanh nhắc hiện "đáy → đỉnh" (−0.770 → ±0.000). Xem `HUONG-3D.md`.
  - **Lưu DXF:** mỗi thang là một block `SAD_THANG_<id>` (nét bậc, cạnh, đường đi lên và mũi tên ở layer NET-MANH, chữ LÊN là TEXT, hatch là HATCH thật), INSERT ở layer THANG. Tham số ghi vào XDATA của INSERT (APPID `SADCU`, chuỗi `THANG:{…}`), AutoCAD giữ nguyên khi sửa, dời, xoay. Mở lại DXF thì INSERT có XDATA này thành thang sống (dời, xoay, lật trong CAD vẫn nhận đúng), dim `n×b=tổng` nằm ở điểm mốc thì nối lại thành dim kèm thang. CAD khác chỉ thấy block thường.
  - Code: hình, chia bậc, điểm mốc, XDATA ở `js/thang.js` (`stCalc()`, `stPickN()`, `stLocal()`, `stAnchors()`, `stPack()`, `stUnpack()`); lệnh ở `stairTool()`, nút kéo `stGrips()`, `stGripApply()`, thanh nhắc khi chọn `stSelChips()`, dim kèm `stDims()`, `stairFollow()` (chạy trong `afterChange()` sau `dimFollow()`), nối lại dim khi mở file `stairRelink()` trong `app.js`. Thang là `{ t: 'blk', k: 'thang', p, a, mx, u, th, st }`, `st = { ki: 'tc' | 'i' | 'l' | 'u', v: 'mb' | 'mc', H, b, w, nf, hw, n1, lp, g, t, z0, cut }`; dim kèm có `e.sd = { id, r: 'run' | 'run1' | 'run2' | 'H' }`. Ghi block có tên và XDATA ở `writeDxf()` (`put()` dùng chung cho model space và block), đọc ở nhánh INSERT của `readDxf()`.
- **Gióng dựng mặt cắt, mặt đứng từ mặt bằng** (chip "Gióng" trên thanh nhắc của Dim, phím Y; kiểu `XLINE`, Nam chốt 12/12/2026). Bản 2D đi trước, mặt cắt liên kết sống với 3D để sau (xem `HUONG-3D.md`):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang gióng, trong lệnh có chip "Dim" để quay lại.
  - Chip "Mặt cắt", "Mặt đứng" (nhớ lần trước). **Mặt cắt:** vuốt đường cắt qua mặt bằng; gióng thả từ mọi chỗ đường cắt cắt qua mép tường, mép lỗ cửa, cửa sổ, cột, trục, bậc thang. **Mặt đứng:** vuốt một nét ở ngoài nhà chạy dọc mặt nhà; gióng thả từ các góc tường, mép cửa, cột, thang nhìn thấy được từ phía mũi tên (điểm bị tường khác che thì bỏ), trục chạy theo hướng nhìn cũng có gióng.
  - Nét vuốt lệch dưới 15° thì hít ngang, đứng. Hướng nhìn mặc định: mặt cắt nhìn lên (mặt cắt đặt dưới mặt bằng), mặt đứng nhìn vào phía có nhà. Chip "Đảo hướng" để lật.
  - Rồi chạm chỗ đặt cốt ±0.000 (có bắt điểm), rê chuột là thấy xem trước; hoặc Xong là đặt ngay dưới bản vẽ. Mũi tên chỉ lên thì mặt cắt thẳng hàng với mặt bằng: gióng chạy liền từ mặt bằng xuống, chạm chỉ chọn cao độ. Hướng khác thì mặt cắt vẫn đứng thẳng (nền nằm ngang, trái phải theo người nhìn), chạm là chỗ đầu trái cốt ±0.000, gióng chỉ nằm trong vùng mặt cắt.
  - Đường cao độ ngang: ±0.000 (nét liền), nền ngoài (chip "Nền", mặc định -0.450), sàn mỗi tầng (chip "Tầng" 3300, chip số tầng), bậu cửa sổ (chip "Bậu" 900, chỉ khi có cửa sổ) và lanh tô (chip "Lanh tô" 2200, khi có cửa), đáy và đỉnh thang, tam cấp bị cắt hay nhìn thấy, các cote gõ tay trên mặt bằng. Trùng nhau thì gộp. Chạm chip để gõ số (không tự bật bàn phím); gõ số khi chưa chọn ô là đổi cao tầng; gõ 3.3 hiểu là 3300; nền gõ -0.45 hay -450 đều được. Nhớ ở `sadcu-giong`.
  - Gióng đứng nét liền (trục thì nét chấm gạch), đường cao độ nét đứt, chữ nhỏ "bậu cửa", "lanh tô" ở đầu trái: tất cả nằm layer **GIONG** (màu 6), mỗi lần đặt là một nhóm (chạm một nét là chọn cả bộ). Chip "Ẩn gióng" tắt bật layer, "Xoá gióng" xoá hết gióng (một bước hoàn tác).
  - Kèm sẵn (không nằm ở GIONG, xoá gióng vẫn còn): mốc ±0.000 và cote tự đọc ở đầu phải các đường cao độ chính (kéo lên xuống là số tự đổi, như lệnh Cao độ), tên "MẶT CẮT A-A" / "MẶT ĐỨNG B" đậm gạch chân ở dưới (layer CHU). Chip "Ký hiệu A-A" (bật sẵn): mặt cắt có vạch đậm ở 2 đầu đường cắt, mũi tên đặc chỉ hướng nhìn và chữ; mặt đứng có nét chấm gạch + 1 mũi tên ở giữa. Ký hiệu ở layer MAT-CAT, cũng là một nhóm. Chữ tự tăng A, B, C… theo các ký hiệu đã có.
  - Cách dùng: vẽ đè tường, sàn, mái lên gióng (bắt giao gióng với đường cao độ), xong thì Xoá gióng hoặc Ẩn gióng.
  - Mỗi lần đặt là một bước hoàn tác, đặt xong vẫn ở lệnh để vuốt tiếp. Ctrl+Z khi chưa đặt là bỏ nét vuốt. Kết thúc: chạm chỗ trống khi chưa vuốt, Xong khi chưa vuốt, chuột phải, Space hoặc Esc.
  - Code ở `giongTool()`, `giongHits()`, `giongLevels()`, `giongBuild()`, `isColE()` trong `app.js`. Gióng có `e.gi = 'v' | 'h'`, chữ ký hiệu có `e.mcs` (chữ A, B…).
- **Đo nhanh và diện tích** (chip "Đo, m²" trên thanh nhắc của Dim, phím K):
  - Không thêm nút trên thanh công cụ (điện thoại đã chật): lệnh Đo nằm chung nút Dim, nút Dim sáng khi đang đo. Trong lệnh Đo có chip "Dim" để quay lại vẽ dim.
  - Chạm 2 điểm (có bắt điểm), hoặc kéo một phát từ điểm này tới điểm kia: ra khoảng cách, kèm ngang, đứng, góc. Không để lại dim trên bản vẽ.
  - Chạm tiếp điểm thứ 3, 4…: ra m² và chu vi của vùng các điểm đó. Chạm lại điểm đầu, nút Xong, chuột phải, Space hoặc Esc là chốt vùng.
  - Chạm vào cạnh hình kín (polyline kín, rectang, circle): ra m² và chu vi của hình. Chạm line, arc, polyline hở: ra chiều dài.
  - Chạm vào lòng vùng kín (phòng giữa các tường) là tự dò biên như BOUNDARY của AutoCAD. Đồ đứng riêng giữa phòng (bàn, cột vẽ rời) không trừ, diện tích tính cả chỗ đồ đứng. Nam chốt: diện tích phòng vẫn tính cả cột giữa phòng, không làm kiểu thông thủy trừ cột. Đồ sát tường (tủ bếp) thì cắt vào vùng, muốn bỏ qua thì bật chip "Chỉ tính tường" (chỉ lấy layer TUONG, tường hatch và lỗ cửa; bản vẽ chưa có tường thì tự lấy mọi nét). Cửa đặt trong tường thì lỗ cửa làm biên, phòng khép kín ở chỗ cửa.
  - Chip "Cộng dồn": chạm lần lượt nhiều phòng, nhiều hình kín ra tổng m² và tổng chu vi (báo giá). Chạm lại vùng đã cộng là bỏ ra.
  - Chip "Ghi m²": gõ tên phòng (bỏ trống cũng được) rồi ghi nhãn "tên + m²" vào bản vẽ, layer CHU, căn giữa ở chỗ chạm. Nhãn liên kết (`e.ar`): tường đổi, kéo grip, Stretch… thì số m² tự đổi; dời, copy nhãn sang phòng khác thì ra m² phòng đó; vùng không còn kín thì hiện "? m²". Kích đúp nhãn là sửa tên. Vùng chạm từng điểm thì nhãn không liên kết.
  - Ô tên phòng (`o-phong` trong ký hiệu) đặt vào lòng phòng thì ô thứ 3 tự ghi m² và tự đổi theo tường. Đặt ngoài vùng kín thì để nguyên số đã gõ.
  - Số m² ghi 2 số lẻ, dấu phẩy (18,24 m²), chu vi theo mét. Chạm chỗ trống không kín là thoát về chọn. Ctrl+Z khi đang chạm điểm là lùi một điểm.
  - Code ở `measureTool()`, `regionAt()`, `areaFollow()` trong `app.js` (chạy trong `afterChange()`), dò vùng ở `findFace()` trong `js/dien-tich.js`.
- **Mũi tên hướng lên bậc, chiều dốc** (chip "Hướng, dốc" trên thanh nhắc của Dim, hoặc thư viện Ký hiệu → "Hướng lên, dốc"; Nam chốt 13/12/2026 theo ảnh mặt bằng 5D có mũi tên đầu rỗng chạy qua các bậc):
  - Không thêm nút trên thanh công cụ. Nút Dim sáng khi đang trong lệnh, có chip "Dim" để quay lại.
  - Kéo một phát từ chân bậc (chỗ thấp) tới chỗ mũi tên chỉ, hoặc chạm 2 điểm; có bắt điểm, khoá phương. Sau điểm đầu gõ số là dài mũi tên theo hướng con trỏ. Dốc (ram, sàn thoát nước, mái) thì kéo theo chiều nước chảy.
  - Hình: một nét thẳng, đầu tam giác rỗng như 5D (chip "Mũi đặc" là tô đặc), chữ đứng giữa thân phía trên nét, luôn đọc xuôi (mũi tên chỉ sang trái, xuống thì chữ tự lật).
  - Chip chữ: "LÊN", "XUỐNG", "Dốc i=%" (chạm lần nữa để gõ độ dốc, gõ 2 là i=2%, 0.5 là i=0,5%), "Không chữ". Nhớ lần trước (`sadcu-hd`).
  - Đặt xong vẫn ở lệnh. Kết thúc: Xong, chuột phải, Space hoặc Esc.
  - Chọn mũi tên: nút vuông ở 2 đầu (kéo một đầu, đầu kia đứng yên), nút tròn ở giữa là dời. Thanh nhắc có LÊN, XUỐNG, i=…% (gõ số khác), Không chữ, "Đổi chiều", "Mũi đặc". Chạm đúp là sửa chữ tự do. Move, Copy, Xoay, Mirror (lật là đổi hướng, chữ vẫn xuôi), Scale (dài theo) dùng như ký hiệu khác.
  - Nền che hatch: tam giác đầu mũi tên và khung chữ che hatch sàn như ký hiệu khác (sàn lát gạch nhìn như ảnh 5D), thân nét không che.
  - Lưu DXF: rã ra LINE, LWPOLYLINE (tam giác) và TEXT ở layer của mũi tên (mặc định CHU), như các ký hiệu khác.
  - Code ở `hdTool()`, `hdSelChips()`, `hdMake()`, `hdEnd()`, nút kéo `hd-a`, `hd-b`, `hd-m` trong `app.js`; hình ở `'huong-doc'` trong `ky-hieu.js`. Mũi tên là `{ t: 'blk', k: 'huong-doc', p: gốc, a: hướng, u, th, hd: { l: dài, f: 1 nếu đầu đặc }, s: chữ }`; lật (mx) được đổi thành quay 180° trong `transform()` của `hinh.js`.
- **Hatch chạm vùng** (kiểu BHATCH chọn điểm của AutoCAD, làm 12/12/2026):
  - Không thêm nút trên thanh công cụ. Vào lệnh bằng: chip "Chạm vùng" trong bảng hatch (chọn hình kín, bấm nút hatch); chọn một nét rời (line, arc, polyline hở) thì nút hatch trên vòng nút vào thẳng lệnh; chip "Hatch vùng" trong lệnh Đo m²; máy tính bấm Shift+H.
  - Chạm vào lòng vùng kín là ra hatch đúng vùng đó, phòng vẽ bằng line rời (file DXF người khác gửi) cũng được. Dò biên chung `regionAt()`, `findFace()` với lệnh Đo m² (chữ T, nét chồng, cung đều nhận).
  - Chip "Mẫu …" mở bảng hatch để chọn mẫu, to nhỏ (nhớ lần trước, lưu ở `sadcu-hvung`).
  - **Hatch nằm dưới cùng, đồ đạc đè lên che** (Nam chốt 13/12/2026, như có wipeout, xclip): dò vùng chỉ theo tường, nét phòng, lỗ cửa, bỏ qua mọi block đồ đạc nên chạm là ra ngay, không lag như CAD khi phòng nhiều đồ. Hatch phủ cả phòng; lúc vẽ thì hatch vẽ trước, rồi tô màu nền lên chỗ đồ đạc nằm trong lòng hatch (chỉ trong lòng hatch), rồi mới vẽ các hình khác. Dời, thêm, xoá đồ là hatch tự lộ ra, tự che, không phải hatch lại.
  - Đồ che hatch: hình kín (rectang, circle, polyline kín, cột có hatch) và block đồ đạc nằm lọt trong khung hatch, tâm nằm trong lòng hatch. Block lấy nét kín lớn nhất (nếu chiếm từ 60% bao lồi), không thì lấy bao lồi các nét. Ký hiệu, chữ cũng có nền che hatch như 5D+ (Nam chốt 13/12/2026): mã cửa, mã sàn, tag hoàn thiện, ô tên phòng, cote… che theo khung kín của ký hiệu và khung chữ (chân ghim, nét dẫn không che); chữ thường, ghi chú, chữ leader có khung hay không đều che theo khung chữ nới ra 0,35 cỡ chữ. Không che: cửa, dim, bản trích, lưới trục, ký hiệu dạng nét (mũi tên, nét gãy, mặt đất, đám mây…, xem `HV_NOMASK`), tường, hình bao cả phòng. Đồ, chữ thò ra ngoài hatch thì chỉ che phần nằm trong lòng hatch.
  - **Sửa 13/12/2026 (Nam báo đồ thư viện chưa che, ô tên phòng):** (1) Mọi hình kín có hatch (không chỉ hatch chạm vùng; trừ tường, cột) đều nằm dưới: `isUnder()`, vẽ to trước nhỏ sau, mỗi cái tô che riêng; lưu DXF tách viền và hatch rồi khoét. Hatch nhỏ nằm trong hatch to (vùng gạch trong sàn gỗ) cũng khoét hatch to. (2) Đồ đạc che theo dáng thật bằng `furnMask()`: vẽ nét món đồ lên lưới ~120 ô, nới 1 ô, loang từ ngoài vào, phần còn lại viền thành đa giác. Dùng cho mọi block đồ đạc kể cả đồ mới thêm vào thư viện, không cần khai báo gì; sofa L che đúng chữ L, bộ bàn ghế che từng ghế. (3) Ô tên phòng (`o-phong`): chữ rỗng không làm hỏng nền che; nút góc `op-c` kéo đổi cỡ ô (`e.ow`, `e.oh` nửa rộng/cao, chữ to nhỏ theo ô); vòng nút ẩn cọ lăn sơn và lật. Dời ô sang phòng khác: nếu phòng ngăn bằng hatch/map sàn khác thì lấy diện tích vùng hatch nhỏ nhất chứa ô. (4) Block CAD: polyline 4 đỉnh vuông góc mà file gốc mất cờ kín (thiếu cạnh thứ 4, 111 chỗ ở 30 món: tủ bếp, bếp, lavabo, bồn tắm…) tự coi là chữ nhật kín (`rect4` trong thu-vien.js).
  - **Tự Join khi hatch** (Nam yêu cầu 13/12/2026: tường đã kín mà nét chưa Join nên không nhận hatch): nét hở nhau tới 5 ly (hoặc ~5px trên màn khi thu nhỏ) vẫn coi là kín. (1) Chọn các nét rời rồi bấm Hatch (nút trên hình, H, BH): chuỗi nào khép kín thì tự Join thành polyline kín; dải tường (dày ước 2·diện tích/chu vi ≤ 400, dài ≥ 3 lần dày) thì thành tường TUONG hatch ANSI31 luôn, hình khác thì mở bảng mẫu hatch; không chuỗi nào kín thì vào Hatch chạm vùng như cũ. (2) Trong Hatch chạm vùng, chạm vào lòng tường vẽ bằng nét rời: các nét viền tự Join thành tường kín TUONG ANSI31 (thay cho hatch không viền); chạm lòng phòng vẫn ra hatch sàn như cũ. Code ở `gapTol()`, `stripLike()`, `hatchJoinSel()`, `hatchJoinFace()`, `hjMake()`; `regionAt()` có thêm tham số `tol` cho `findFace()`.
  - Chạm lại vùng đã hatch là đổi sang mẫu, cỡ đang chọn. Mỗi lần chạm là một bước hoàn tác. Chạm chỗ chưa kín thì báo và thoát về chọn. Kết thúc: Xong, chuột phải, Space hoặc Esc.
  - Hatch tạo ra là polyline kín chỉ có hatch, không viền (`ho: 1`), layer HATCH; không có nút kéo, không bắt điểm, không làm biên cắt cho Trim, không làm biên cho Đo m². Chạm vào lòng hatch là chọn nó (sát biên thì nhường cho nét). Chưa tự chạy theo khi sửa nét biên phòng (chạm lại để hatch lại).
  - **Mẫu sàn gỗ xương cá** (Nam thêm 13/12/2026): `XC_604X94` (Dynatex D818), `XC_600X115` (Ziccos S216B), `XC_753X116` (TD Carb CP 12-04), đứng đầu bảng hatch ngay sau SOLID. Chỉ là các ván chữ nhật ghép xương cá, ván chéo 45°, kích thước thật (không nhân tỷ lệ bản vẽ, nút −, + vẫn to nhỏ được), không có vân. Trên SADCU dựng từng ván rồi cắt theo biên (`hbLines()`); ghi DXF bằng mẫu PAT đúng tuyệt đối (`hbPat()`: mỗi họ đường cách nhau gcd(dài, rộng) mm, một nét mỗi chu kỳ 2·dài·rộng/gcd), nên AutoCAD mở ra y hệt và mở lại SADCU vẫn đúng mẫu. Thêm cỡ mới: thêm một dòng vào `HB` trong `js/hatch.js`.
  - **Mẫu gạch lát** (Nam thêm 13/12/2026), kích thước thật, cạnh dài nằm ngang, mỗi cỡ có lát thẳng (`GACH_600X300`) và lát so le nửa viên (`GACH_600X300_SL`): 600x300, 800x400, 900x450, 1200x600, 600x600, 1000x1000, 1200x1200. Nằm ngay sau các mẫu xương cá trong bảng hatch. Thêm cỡ: thêm một dòng vào `GACH` trong `js/hatch.js`. Mẫu kích thước thật (xương cá, gạch) nằm trong `REAL`, không nhân tỷ lệ bản vẽ.
  - **Mẫu ván sàn gỗ lát so le** (Nam thêm 13/12/2026): `SAN_1220X167` (TD Mercury ME 63), `SAN_1291X193` (Egger Pro Aqua EPL101), `SAN_1845X188` (Kronotex D4795), `SAN_1380X193` (My Floor M1240), `SAN_1200X191` (AGT PRK911). Kích thước thật, cạnh dài nằm ngang, mỗi hàng lệch 1/3 ván (lặp sau 3 hàng), nằm ngay sau xương cá trong bảng hatch. Thêm cỡ: thêm một dòng vào `SAN` trong `js/hatch.js`.
  - **Bê tông cốt thép `BTCT`** (Nam gửi mẫu 13/12/2026): nét chéo 45° đi từng cặp sát nhau (cách 2.1) rồi khoảng hở (chu kỳ 12.7), ghép tam giác, chấm AR-CONC thu 0.15, theo tỷ lệ bản vẽ như ANSI31; nằm ngay sau các mẫu gạch trong bảng hatch, lệnh cột dùng lại.
  - **Gạch lục giác và gạch vuông có viên nhỏ chèn góc** (Nam thêm 13/12/2026): `GACH_LG_200X230` (lục giác đều đỉnh nhọn, cạnh 115, 2 cạnh song song cách ~200, 2 đỉnh cách 230). `GACH_BH_500X500` (gạch giả cổ 500 cắt 4 góc, viên nhân hình thoi rộng 73) và `GACH_BH_447X447` (kiểu Monet 44.7, viên nhân rộng ước 100, đoán theo ảnh). Danh sách ở `LG`, `BH` trong hatch.js; cỡ thật, có Tự canh (`cellsOf` sinh ô lục giác / ô bát giác).
  - **Gốc lát, xoay mẫu, hướng lát** (Nam chốt 13/12/2026, áp cho mọi mẫu hatch, cả hình kín có hatch thường): hatch có gốc mẫu `po` và góc mẫu `pa`. Chọn hatch có nút gốc lát (`hp-o`): kéo thả tới chỗ bắt điểm bất kỳ (góc phòng, giữa cửa, giữa nhà) là đỉnh viên đầu tiên đặt ở đó. Phím ↑ hoặc chip "Xoay mẫu 90°" xoay mẫu quanh gốc lát (chọn toàn hatch chạm vùng thì ↑ xoay mẫu, không xoay hình). Chip "Tự canh" (mẫu ván, gạch): thử đặt đỉnh viên vào từng góc vùng và lưới điểm trong một viên, chọn chỗ ít mẩu vụn nhất (mẩu dưới 30% viên); hatch chạm vùng mới tạo tự canh luôn, hatchPick đổi sang mẫu ván, gạch cũng tự canh. Chip "Hướng lát" bật mũi tên (Nam sửa 13/12/2026: không chữ, chỉ chấm + mũi tên đặc). Gạch (GACH_, gạch cắt góc, lục giác): chấm ở giữa viên đầu tiên, mũi tên ra các phía còn gạch trong vùng: viên giữa nhà 4 hướng, áp tường 3 hướng, ở góc 2 hướng (`hatchTile`, thử tâm viên kế bên có trong vùng không). Phía nào hết gạch thì gốc mũi tên dời sát về phía đó 0.3 viên (viên góc: hình chữ L, gốc cách 2 tường 0.2 viên, mũi tên dài thêm 20%; áp tường: gốc cách tường 0.25 viên, mũi tên 2 đầu chạy dọc tường + 1 mũi vào trong), chấm ở gốc mũi tên (Nam vẽ mẫu 13/12/2026). Xương cá, ván, mẫu khác: 1 mũi tên từ gốc lát (xương cá hướng mũi nhọn). Dài: kéo nút ở đầu mũi tên (`hl-t`, lưu `e.hlL` mm thật; mặc định 0.45 cạnh viên (nằm gọn trong viên), mẫu khác 7mm giấy; đầu mũi tên 1.5mm giấy, chấm 0.55mm, không quá 0.3 và 0.12 chiều dài). To nhỏ: chip "Mũi tên nhỏ"/"Mũi tên to" (`e.hlS`, đầu mũi tên và chấm). Vẽ trên cùng, đi theo gốc và góc mẫu, layer CHU. Dời, xoay, lật hình thì gốc, góc mẫu đi theo (`G.transform`).
  - DXF: gốc, góc mẫu ghi vào từng họ đường PAT (53 cộng góc, 43/44 dời gốc, 45/46 xoay) và mã 52; mở lại thì đọc ra `po`, `pa` từ họ đường đầu tiên (hatch AutoCAD có gốc riêng cũng hiện đúng chỗ). Mũi tên hướng lát ra LINE, CIRCLE tô đặc, TEXT.
  - Code: `patLinesAt()`, `bestOrigin()`, `cellsOf()`, `clipArea()` trong `hatch.js`; `hatchAlign()`, `hatchRot90()`, `hatchAuto()`, `hatchArrow()`, `hatchArrowToggle()`, grip `hp-o` trong `app.js`.
- **Map ảnh vật liệu** (Nam thêm 13/12/2026, kiểu mặt bằng màu 5D+): tô ảnh vật liệu thật vào vùng thay cho nét hatch.
  - Không thêm lệnh mới: map là mẫu hatch tên `MAP_…`, nằm đầu bảng hatch (mục "Map ảnh vật liệu", trên mục "Nét hatch"). Chạm vùng, kéo nút gốc lát (bắt điểm), ↑ / chip "Xoay mẫu 90°", "Tự canh", "Hướng lát", −/+ to nhỏ, đồ đạc che map… dùng chung y như hatch.
  - Đúng kích thước thật: mỗi ảnh ghi nó phủ bao nhiêu mm (`tw`, `th`), không nhân tỷ lệ bản vẽ. Ảnh khớp đúng khe với nét PAT của nó: ván so le 1/3 (`cell: [dài, rộng, 1/3]`), xương cá dùng chung mẫu `XC_…` (`base`), gạch (`cell: [rộng, cao, 0 hoặc 1/2]`), vật liệu liền (cỏ, sỏi, bê tông, thảm, terrazzo) dùng nét GRASS, GRAVEL, AR-CONC, AR-SAND.
  - 18 map có sẵn, màu theo bản 5D màu Nam gửi: gỗ sồi sáng 1200x150, gỗ xám 1500x180, óc chó 1200x190, sàn gỗ ngoài trời đen 1800x140, xương cá 604x94 / 600x115 / 753x116, gạch kem 600 và 800, gạch xám vân đá 600 (WC), marble trắng 1200x600, gạch giả bê tông 1200x600 so le, tấm bê tông lối xe 3000x1000, cỏ, sỏi đá rửa, bê tông mài, thảm xám, terrazzo. Ảnh do SADCU tự sinh (`anh/map/sinh-map.py`, không lấy ảnh của ai), JPEG 9–95 KB, chỉ tải khi dùng. File PDF 5D-template_concept Nam gửi chỉ có nét (không có ảnh) nên không trích được map. Thêm map: thêm ảnh vào `anh/map/` và một dòng vào `MAP_DEF` trong `js/hatch.js`.
  - **Map từ ảnh thật Nam gửi** (13/12/2026, đứng đầu danh sách map): xương cá sồi 600x150, xương cá đôi sồi trắng 2 ván 600x104 (mẫu nét `XC_600X150`, `XC_600X208` thêm vào `HB`), vỉ gỗ nhựa ngoài trời 300x300, terrazzo xám 600x600 và 600x1200, gạch trắng 600x600, gạch trắng 600x300 ron đen, gạch đỏ Hạ Long 300x300, kitkat trắng 75x300, kitkat xanh rêu 60x300. Kích thước đo theo tỷ lệ viên trong ảnh và tên file (ảnh không ghi cỡ thật): sai cỡ thì sửa `cell`/`tw`/`th` trong `MAP_DEF`. Gạch cắt theo ron (`anh/map/cat-anh-nam.py`); xương cá thì dò lưới ván trong ảnh rồi dựng lại ô lặp, mỗi ván lấy trọn từ một ván nằm gọn trong ảnh nên không có vết cắt giữa ván (`anh/map/xuong-ca-tu-anh.py`). Ảnh gốc là ảnh Nam gửi, không phải ảnh SADCU tự sinh.
  - Ảnh của ae: nút "+ Ảnh" trong bảng, chọn ảnh một tấm rồi gõ kích thước thật `rộng x cao` (mm, một số là vuông). Ảnh thu về cạnh dài 768 px, lưu trong máy (`sadcu-maps`), tên `MAPU_…`. Nút × chỉ ẩn khỏi bảng, bản vẽ đang dùng vẫn giữ ảnh.
  - Vẽ: ảnh lặp bằng canvas pattern theo gốc `po`, góc `pa`; thu nhỏ bản vẽ thì dùng ảnh thu nhỏ sẵn (không nhiễu vân). Ảnh chưa tải xong thì tạm vẽ nét.
  - DXF: AutoCAD không giữ ảnh trong hatch, nên ra HATCH nét tương ứng (khe ván, ron gạch đúng cỡ thật) tên `MAP_…`, giữ gốc, góc. Mở lại SADCU thấy tên `MAP_…` là ra ảnh. Ảnh của ae ghi thêm XDATA `MAP:{k,w,h}`; máy khác chưa có ảnh thì ra lưới tấm đúng cỡ.
  - Code: `MAPS`, `addMap()`, `MAP_DEF`, `patBase()` trong `hatch.js`; `mapFill()`, `mapImg()`, `mapLevel()`, `mapAddUser()`, `USERMAP`, mục map trong `hatchPick()` ở `app.js`; XDATA `MAP:` ở `hatchOut` và nhánh HATCH của `readDxf()` (`dxf.js`).
  - Lưu DXF ra HATCH (không thêm LWPOLYLINE), chỗ đồ đạc che được khoét ra thành lỗ (AutoCAD không có kiểu che này). Xuất ảnh cũng che như trên màn hình. Mở DXF: hatch không trùng hình kín nào thì giữ là hatch không viền như AutoCAD (trước đây hiện thêm viền).
  - Code ở `hvTool()`, `hvSimplify()`, `hvOpen()`, `hvMaskOf()`, `hvMasks()`, `drawList()` (vẽ hatch trước, tô che), `hvBake()` (khoét khi lưu DXF), `hatchPick(tm)`, `regionAt(p, w, hint, noBlk)` trong `app.js`; nhánh `ho` ở cuối phần đọc HATCH trong `readDxf()` (`dxf.js`).
- **Ngạch cửa đi** (Nam thêm 13/12/2026): ngạch đá, gạch ở ô cửa, ngắt giao giữa vật liệu sàn trong và ngoài phòng (hay gặp ở cửa phòng khách, phòng ngủ vào vệ sinh, sảnh vào nhà).
  - Không tự bật (có cửa sàn tràn qua 2 phòng thì không cần ngạch; sàn gỗ thì là nẹp chặn). Chọn cửa đi đang nằm trong tường (cửa 1 cánh, 2 cánh, block sửa ra từ cửa) thì thanh nhắc có chip "Ngạch". Chọn nhiều cửa thì bật tắt cả loạt.
  - Mặc định chỉ là nét chữ nhật trong lòng tường ở ô cửa (rộng cửa × dày tường). Chip "Vật liệu ngạch" mở bảng hatch, map ảnh (đá marble, gạch, terrazzo…), −/+ to nhỏ; ván, gạch tự canh ít mẩu vụn. Có vật liệu thì có thêm "Xoay vân 90°", "Bỏ vật liệu". Tắt ngạch rồi bật lại vẫn nhớ vật liệu.
  - Ngạch là hình con của cửa: dời, đổi rộng, lật, xoay cửa trong tường, Stretch, copy là ngạch đi theo. Ngạch vẽ dưới khuôn, cánh; hatch, map theo layer HATCH như hình thường.
  - Hatch chạm vùng: cửa có ngạch thì lỗ cửa là biên, sàn hai phòng dừng đúng hai mép ngạch. **Cửa đi không có ngạch thì sàn tràn qua ô cửa** (Nam chốt 13/12/2026): chạm một phòng là sàn chạy qua cửa sang phòng bên kia thành một vùng, như sảnh lát một loại gạch chạy ra ngoài. Muốn một viên đá to tràn qua cả cửa (rộng hơn ô cửa) thì vẽ hình chữ nhật đè lên ô cửa rồi gán map đá: hình kín nằm trong lòng sàn tự che sàn. Sàn tràn qua cửa mà hở ra ngoài (cửa chính chưa có nét sân) thì tự lùi về cách cũ: mọi lỗ cửa làm biên, có báo. Đo m², nhãn m² phòng vẫn lấy lỗ cửa làm biên như cũ. Hatch đã tô trước khi bật, tắt ngạch thì không tự tách, gộp: chạm lại vùng để hatch lại. Code ở `regionSegs()` (`noBlk === true` mở cửa không ngạch, `noBlk = 2` đóng hết) và `hvTool()`.
  - Bảng kê lát sàn có dòng riêng cho ngạch có vật liệu: "Ngạch đá marble trắng", kích thước rộng cửa × dày tường, số viên là số ngạch (mỗi cửa một viên), m² cộng theo; bật "Theo phòng" thì phòng ghi "Ngạch cửa" (`lsCount()`).
  - DXF: ngạch ra LWPOLYLINE kín + HATCH (map ra nét đúng cỡ như hatch map khác) theo layer của cửa, như các nét khác của cửa.
  - Dữ liệu: cửa có `ng: 1`; vật liệu `ngh` (tên mẫu), `ngs` (to nhỏ), `ngo` (gốc lát), `nga` (góc mẫu), toạ độ riêng của cửa. Hình ngạch sinh ở `ngachLocal()` trong `thu-vien.js` (hình con có `ngach: 1`). Bảng kê vật liệu sàn lấy ngạch qua `ngachOf(cửa)` trong `app.js`: `{ ring, area, hatch, hs, w, tk }`. Chip ở `ngSelChips()`, bảng vật liệu ở `ngPat()`.
- **Nẹp sàn, len chân tường tự sinh** (Nam duyệt phương án 13/12/2026 theo ảnh mặt bằng có ghi chú nẹp, len):
  - Không thêm nút. Chip "Nẹp, len" khi chọn hatch sàn, trong Hatch chạm vùng (sau khi đã hatch), chip "Sinh nẹp, len" trong lệnh Kê lát sàn và khi chọn bảng kê. Bấm là sinh lại hết nẹp, len tự sinh của cả bản vẽ (một bước hoàn tác); nét vẽ tay trên layer NEP, LEN giữ nguyên.
  - Nhóm vật liệu tự nhận theo mẫu: gỗ (XC_, SAN_, map nhóm gỗ), gạch (GACH_, map gạch, đá, terrazzo, bê tông mài, kitkat), khác (cỏ, sỏi, thảm…). Map ảnh của ae có chữ gỗ, sàn, xương cá trong tên là gỗ, còn lại là gạch.
  - **Nẹp** (layer NEP, nét đứt, có nhãn chữ nhỏ ghi loại dọc nét): hai vùng sàn cách nhau dưới 40 mm (một nét chia, không có vách) mà một bên gỗ, bên kia gạch, đá, khác → nẹp kim loại dọc cạnh chung (xanh). Hai bên cùng gỗ → nẹp T gỗ - gỗ (tím), mặc định nhựa, đổi kim loại bằng chip (nhớ lần trước, `sadcu-nl`). Gạch - gạch không nẹp.
  - Lỗ cửa đi (cửa trong tường): sàn hai bên cửa gỗ - gỗ (kể cả khi sàn tràn qua cửa không ngạch thành một vùng, vì gỗ không lát tràn qua cửa được) → nẹp T ở giữa lòng tường, dài bằng rộng cửa; gỗ - gạch → nẹp kim loại; gỗ mà bên kia không có sàn (cửa chính ra ngoài) → nẹp kết thúc; gạch - gạch không nẹp. Cửa có ngạch: phía nào là gỗ thì nẹp kim loại sát mép ngạch.
  - **Len** (layer LEN, nét liền đỏ, nằm đúng mép sàn sát tường): cạnh vùng sàn không giáp vùng sàn khác, trừ lỗ cửa đi và hai má lỗ cửa khi sàn tràn qua cửa (cửa sổ vẫn có len). Hai vùng sàn chồng lên nhau thì không tính là giáp. Quanh cột cũng có len. Sàn gỗ mặc định len gỗ, sàn gạch len gạch nổi, sàn khác không len. Chọn hatch phòng có chip len chạm là đổi vòng: gỗ (len gỗ, len nhựa, không len), gạch (len gạch nổi, len gạch âm, nẹp nhựa chân tường, không len); lưu trên hatch (`e.lent`) nên sinh lại vẫn giữ, len phòng đó sinh lại ngay.
  - Sửa: nẹp, len là line thường, kéo, xoá đoạn nào cũng được. Chọn nét nẹp, len có chip đổi loại, "Sinh lại nẹp, len", "Ẩn nẹp, len" (tắt layer NEP, LEN). Sinh lại thì mất phần sửa tay trên nét tự sinh (trừ loại len theo phòng).
  - **Bảng kê lát sàn** có thêm bảng con "NẸP SÀN, LEN CHÂN TƯỜNG" ngay dưới: STT, Phòng (khi Theo phòng, len tách theo phòng, nẹp ghi -), Nẹp, len, Quy cách, Dài (m), Số lượng (+% hao hụt của bảng). Thanh chuẩn: len gỗ, len nhựa 2400, nẹp chân tường nhựa 2500, nẹp 2700, len gạch tính viên 600. Chip "Kê nẹp, len" bật tắt bảng con (`e.tk.nl`). Bảng sống: xoá, sửa nét nẹp, len là bảng tự cộng lại. "Chép số liệu" có thêm phần nẹp, len.
  - Chưa tự chạy theo khi sửa tường, cửa, hatch: bấm "Nẹp, len" lần nữa.
  - Code ở `NL_T` (loại, thanh chuẩn, màu, nhãn), `nlGrp()`, `nlBuild()` (dò cạnh giáp nhau, lỗ cửa), `nlGen()`, `nlLabel()`, `nlRetype()`, `nlSelChips()`, `nlRows()` (dòng cho `lsCount()`), bảng con trong `lsLocal()` ở `app.js`. Nét có `e.nl = { k loại, h id sàn, h2 id sàn bên kia, lp chỗ đặt nhãn }`, nhãn là chữ `e.nl = { lab: 1, of: id nét }`.
- **Sửa đỉnh polyline, đổi dài nét** (kiểu PEDIT, LENGTHEN; Nam chốt 13/12/2026): không thêm nút, làm ngay trên nút kéo. Chạm thường vào đỉnh vẫn là chọn góc bo, vát.
  - **Giữ lâu nút** (tay, bút, chuột giữ 0,5 giây không rê; máy tính bấm Ctrl+chuột trái là mở ngay) hiện menu nhỏ cạnh nút: đỉnh polyline, góc rectang → "Xoá đỉnh" (hình kín còn ít nhất 3 đỉnh, nét hở 2; cạnh nối qua chỗ bỏ là cạnh thẳng); nút giữa cạnh (polyline, rectang, giữa line) → "Thêm đỉnh" (ở giữa cạnh, kéo nút mới để đổi hình), "Thành cung" (hình kín phồng ra ngoài, phồng 1/5 dây cung); thoi hồng giữa cung → "Thêm đỉnh" (tách đôi cung, vẫn cong như cũ), "Thành thẳng", "Đảo phía cung". Rectang, line bị sửa đỉnh thì thành polyline (giữ layer, hatch). Mỗi lần là một bước hoàn tác.
  - Cạnh cung của polyline có nút thoi hồng ở giữa cung: kéo là phồng, xẹp (hai đầu đứng yên), nhãn "Cung R … · phồng …", gõ số khi đang kéo vẫn dùng được.
  - **Chạm nút đầu** line, cung, polyline hở là vào đổi dài: thanh nhắc ghi dài hiện tại (polyline ghi cả đoạn đầu, cuối), gõ dài mới, hoặc `+200`, `-200` (phím + trên máy tính). Chip "Dài mới", "Thêm", "Bớt" (cho bàn phím số điện thoại không có dấu +), polyline có chip "Theo cả nét" / "Theo đoạn cuối" (nhớ lần trước, `sadcu-len`, `sadcu-len-seg`). Gõ là thấy xem trước kèm nhãn "Dài …". Đầu thẳng dời theo phương đoạn, đầu cung giữ tâm, R. Chạm chỗ trống, Thôi, Esc là thôi.
  - Chữ layer giữa hình đè lên nút kéo (giữa line) thì tự lùi xuống cho bấm được nút.
  - Code ở `gripMenu()`, `gmOk()`, `vxEdit()`, `vxDel()`, `vxAdd()`, `vxArc()`, `lenEnd()`, `lenPlan()`, `lenTool()` (lệnh `len`) trong `app.js`; nút `pl-b` trong `gripsOf()`, `gripApply()`; giữ lâu ở `down()` của `selTool()` (`st.hold`, `mode: 'held'`).
- **Bo góc và vát góc (Fillet, Chamfer chung nút hồng):**
  - Nam chốt không làm lệnh Chamfer riêng. Vát góc là một tuỳ chọn của nút hồng bo góc: chip "Bo cong" hoặc "Vát góc" trên thanh nhắc, nhớ kiểu dùng lần trước.
  - Polyline: chạm các đỉnh cần làm (chạm lại để bỏ), đỉnh đã chọn có vòng hồng. Chip "Chọn hết góc" là chọn cả hình. Kéo nút hồng thì bo hoặc vát tất cả góc đã chọn, có số xem trước; chạm nút hồng thì gõ số hoặc chọn nhanh, trong đó có chip "Góc đã chọn" và "Cả hình".
  - Muốn góc này bo, góc kia vát thì chọn góc này làm Bo cong, xong chọn góc kia làm Vát góc.
  - Rectang: nút hồng bo hoặc vát cả 4 góc. Vát thì rectang thành polyline kín (giữ layer, hatch). Chip "Từng góc" đổi rectang thành polyline để chọn từng góc.
  - Vát: gõ `50` là vát đều 50 hai cạnh, gõ `50,30` là 50 trên cạnh tới, 30 trên cạnh đi. Vát 0 là trả về góc vuông. Hai góc vát chung một cạnh ngắn thì tự co lại cho vừa, có báo.
  - Bo là tham số (`v[i][3]` của đỉnh, đổi R lúc nào cũng được). Vát thì thay đỉnh bằng 2 đỉnh mới, sửa lại bằng Ctrl+Z.
  - Chỉ bo, vát được góc nằm giữa 2 nét thẳng. Góc dính cung thì bỏ qua, có báo.
  - Hai line chưa chạm nhau: chọn cả hai, bấm nút nối góc trên vòng nút. Nối xong hiện luôn thanh Bo cong / Vát góc cho góc vừa nối (vát 0 là góc vuông như AutoCAD).
  - Code ở `filletTool()`, `chamferPl()`, `filletPl()`, `rectToPl()`, `plCorner()` trong `app.js`; grip `pl-r`, `rc-r` trong `gripApply()` theo `FILMODE`.
- **Sửa block (kiểu BEDIT/REFEDIT):**
  - Kích đúp chuột hoặc chạm đúp tay/bút vào block là vào sửa block. Trên thanh dưới cũng có nút "Sửa block". Cote và ký hiệu có chữ thì kích đúp vẫn là sửa chữ.
  - Nét của block rã ra ngay tại chỗ, phần còn lại của bản vẽ mờ đi, không chạm được. Co kéo, vẽ thêm, xoá bớt bằng các lệnh thường, hoàn tác được từng bước.
  - Thanh nổi trên cùng có "Huỷ" và "Lưu". Lưu xong cả lần sửa là một bước hoàn tác.
  - Block của Nam (Của tôi): mọi bản trong bản vẽ cập nhật theo, thư viện cũng cập nhật.
  - Block thư viện có sẵn: lưu thành block mới "<tên> (sửa)" vào Của tôi, chỉ các bản cùng cỡ với bản đang sửa đổi theo. Block gốc trong thư viện giữ nguyên.
  - Cửa sửa xong vẫn là cửa: vẫn tự bắt vào tường, khoét tường, lật cửa được như cửa thư viện.
  - Đang sửa block thì không mở file, bản mới, lưu DXF, xuất ảnh, tạo block. Phải Lưu hoặc Huỷ trước.
- **Mở file DWG** (menu Tệp → Mở file DWG, DXF; nút "Mở DWG, DXF" ở màn đầu; kéo thả file vào cửa sổ):
  - Mở thẳng DWG, khỏi đổi sang DXF. Nhận ra DWG bằng 6 byte đầu (`AC10xx`), không theo đuôi file.
  - Dùng chung bộ đọc LibreDWG (WebAssembly) của coicad ở `coicad/lib`, không chép thêm bản nào. Nâng cấp thư viện bên coicad là SADCU được luôn.
  - Đọc ở luồng nền (`js/doc-dwg.js`) cho khỏi đứng màn hình: DWG → DXF trong bộ nhớ → `readDxf()` như mở file DXF, nên layer, block, polyline, arc, chữ, dim, hatch đi chung một đường. Đọc xong đóng luồng để trả bộ nhớ.
  - Thanh báo giữ nguyên trong lúc đọc (Đang đọc DWG…, Đang dựng hình…), xong báo số đối tượng và số giây.
  - Mở xong phóng vào phần chính của bản vẽ, bỏ qua mấy nét lạc ở rất xa (hay gặp ở file người khác gửi). Nút phóng hết vẫn thấy đủ.
  - Chữ đọc theo bảng mã của file (`$DWGCODEPAGE`): chữ Trung, Nhật, Hàn, Việt đều ra đúng.
  - Hatch (cả khi mở DXF): mỗi vòng biên ngoài thành polyline kín có hatch, giữ mẫu và tỷ lệ; trùng biên với hình kín có sẵn thì gắn hatch vào hình đó (tường không bị nhân đôi). Đảo bên trong hatch và biên dạng spline thì bỏ.
  - Lưu vẫn ra DXF, không ghi DWG.
  - Sức máy: file DWG vài MB mở trong 1, 2 giây trên mọi máy. File thử DT (2).dwg 50 MB (763 nghìn nét) mở mất khoảng 10 giây trên máy tính, cần khoảng 1,5 GB bộ nhớ nên điện thoại gần như chắc chắn không mở nổi, iPad đời mới thì tuỳ máy. Bản vẽ trên 200 nghìn nét thì báo máy yếu sẽ giật, và máy không tự lưu được (nhắc Lưu DXF). iPhone, iPad, Android bỏ bộ lọc đuôi file để file .dwg không bị làm mờ.
  - Code ở `openFile()`, `openDwg()`, `loadRead()`, `fitCore()` trong `app.js`; `decodeDxf()`, `hatchLoops()` trong `dxf.js`. `readDxf()` đọc lần lượt từng cặp mã, không tách cả file ra mảng.
- **Mở bản vẽ người khác gửi, mở từ link** (Nam yêu cầu 13/12/2026):
  - Không có nút Mở riêng (Nam chốt 13/12/2026: "cứ vào logo"). Menu logo có "Mở file DWG, DXF" và "Mở bản vẽ từ link". Kéo thả file vào cửa sổ cũng mở.
  - Dán link: Dropbox (đổi sang `dl.dropboxusercontent.com` mới tải được), OneDrive (qua `api.onedrive.com/v1.0/shares/u!…`), GitHub (blob → raw), link tải thẳng có CORS. Google Drive cần khoá API (`DRIVE_KEY` trong `app.js`); chưa có khoá thì báo ae tải file về máy. Trang không cho tải thẳng thì báo tải về máy. Tải từng khúc, báo số MB.
  - Nút "Chép link sadcu" ra `sadcu/?mo=<link file>`: ai bấm là sadcu mở thẳng bản vẽ đó (máy tính, điện thoại, iPad). Mở xong bỏ `?mo` khỏi thanh địa chỉ để tải lại trang không đè bản đang sửa.
  - Android (đã thêm sadcu ra màn hình chính): Zalo, Gmail bấm Chia sẻ → sadcu. `share_target` trong `manifest.webmanifest` POST tới `?chia-se`; `sw.js` giữ file trong cache `share-sadcu` (tên không bắt đầu bằng `sadcu` để khỏi bị xoá khi đổi bản), app mở rồi xoá. iPhone, iPad chưa có chia sẻ vào web app: Lưu vào Tệp rồi Mở file DWG, DXF.
  - Máy tính cài sadcu bằng Chrome, Edge: `file_handlers` cho .dwg, .dxf, mở bằng sadcu qua `launchQueue`.
  - Code ở `linkSrc()`, `openLink()`, `openLinkBox()`, `openOnLaunch()`, `menuAct()` trong `app.js`.
- **Xoay 90° bằng phím ↑** (Nam chốt 12/12/2026):
  - Máy tính: đang chọn một hay nhiều hình thì bấm ↑ là xoay 90° ngược kim đồng hồ, bấm nữa là thêm 90°. Mỗi lần bấm là một bước hoàn tác. Giữ phím không xoay liên tục.
  - Tâm quay mặc định là tâm khung bao vùng chọn (bấm 4 lần về đúng chỗ cũ). Chip "Điểm quay" trên thanh nhắc: chạm một điểm (có bắt điểm) làm tâm quay, hiện dấu hồng; giữ tới khi đổi vùng chọn, chip "Điểm quay ✕" là về tâm. Esc khi đang chọn điểm là thôi.
  - Đang cầm hình thì ↑ xoay quanh chỗ đang cầm, chưa ghi gì cho tới khi thả: kéo hình bằng chuột (xoay quanh điểm ấn), Move, Copy (sau khi chạm điểm gốc thì quay quanh điểm gốc, trước đó quanh tâm; Copy nhiều lần giữ góc), đặt đồ thư viện, block của tôi, cửa (thả xuống mới ghi), thang (như chip "Xoay 90°", đang sửa thang thì xoay luôn). Trong lệnh Xoay thì ↑ xoay luôn 90°, vẫn ở lệnh (bật Copy thì ra bản xoay). Ctrl+Z trong lệnh là lùi một lần bấm.
  - Cửa trong tường không bật ra khỏi tường: ↑ đổi bản lề rồi đổi phía mở xen kẽ, 4 lần về như cũ (cánh đi vòng 4 góc). Đặt cửa vào tường mà bấm ↑ trước thì cũng vậy. Cửa sổ trong tường thì báo, kéo ra ngoài mới xoay.
  - Dim liên kết chạy theo, đổi số như xoay tay. Chọn cả lưới trục, tường theo trục, cửa một lượt rồi ↑ thì cả cụm xoay, tường vẫn bám trục.
  - Đang gõ số dở (bàn phím số có số) thì phím mũi tên ↑ ↓ ← → là hướng, như nút mũi tên trên bàn phím số. Ngoài ra ↓ ← → chưa dùng.
  - iPad, điện thoại: chip "Xoay 90°" và "Điểm quay" trên thanh nhắc khi đang chọn; chip "Xoay 90°" trong Move, Copy, Xoay, khi đặt đồ thư viện (ghi số độ đang xoay). Không thêm nút trên thanh công cụ.
  - Code ở `rot90Key()`, `rotSel90()`, `pivOf()`, `doorFlip()`, `doorQuarter()`, `dragRot()` và `rot90()` của từng lệnh (`selTool`, `xformTool`, `placeTool`, `stairTool`) trong `app.js`.
- **Lệnh Xoay: chạm điểm quay ngay trên hình, chip "Theo nét"** (Nam chốt 13/12/2026):
  - Vào lệnh Xoay thì hình đang chọn vẫn hiện bình thường (không nét đứt chọn, không nút, điểm kéo quanh hình) để thấy chỗ mà chạm. Chỉ khi đang xoay xem trước thì hình gốc mờ đi, bản xoay hiện màu xem trước.
  - Chạm điểm quay ngay trên hình: đỉnh, trung điểm, điểm bất kỳ trên cạnh (bắt điểm gần nhất), hay điểm của hình khác. Điểm quay hiện dấu hồng. Đã chọn "Điểm quay" khi đang chọn hình thì vào lệnh là có sẵn điểm đó.
  - Có điểm quay rồi: rê chuột hoặc kéo tay để xoay, gõ góc, hoặc ↑ (chip "Xoay 90°") xoay 90° quanh đúng điểm đó, vẫn ở lệnh, bấm tiếp là xoay tiếp. Chip "Đổi điểm quay" để chạm lại điểm khác. Ctrl+Z lùi lần xoay vừa rồi, hết thì bỏ điểm quay.
  - Điện thoại: không tự bật bàn phím số cho khỏi che hình, chạm ô Góc mới bật.
  - Chip "Theo nét": chạm một cạnh lệch của hình là xoay về ngang hoặc đứng gần nhất (quanh điểm quay nếu đã có, không thì quanh chỗ chạm trên cạnh). Rồi chạm một nét khác (không thuộc hình) là xoay tiếp cho cạnh đó song song với nét ấy, quay ít nhất. Mỗi lần là một bước hoàn tác, vẫn ở lệnh.
  - Code ở `xformTool()` (`rotK`, `vis()`, `alTap()`, `rotBy()`), cờ `plainSel` của lệnh bỏ nét đứt chọn trong `render()` của `app.js`.
- **Scale gõ kích thước kiểu SketchUp** (Nam chốt 13/12/2026: vẽ phác rồi Scale, kéo và gõ số có đuôi mm là ra đúng kích thước):
  - Trong Scale, gõ số có đuôi `mm`, `cm`, `m` (3600mm, 360cm, 3.6m) là kích thước mới, cả vùng chọn phóng đều theo. Kéo (rê) ngang thì số là rộng mới, kéo đứng thì là cao mới; dòng nhắc, nhãn ô số đổi theo. Gõ số trơn vẫn là hệ số (2, 0.5) như SU.
  - Chưa chạm điểm gốc mà gõ luôn 3600mm thì gốc là góc dưới trái khung bao, rộng ra đúng 3600.
  - Điện thoại, iPad (bàn phím số không có chữ): bật chip "Gõ mm" (trước là "Gõ rộng mới") thì số gõ là kích thước mm, theo phương kéo như trên.
  - Đang gõ 3600mm thì hình xem trước nhảy ngay đúng cỡ sẽ ra (nhãn ô số ghi Rộng mới, Cao mới).
  - Code ở `unitMm()`, `scAx()` trong `xformTool()`; phím m, c vào ô số nhờ cờ `unitKey` của lệnh.
- **Scale theo tham chiếu** (chip "Tham chiếu" trong lệnh Scale, như SCALE > Reference của AutoCAD; Nam chốt 13/12/2026): dùng nhiều để chỉnh tỷ lệ file PDF đổi sang DXF.
  - Không thêm nút. Trong Scale bật chip "Tham chiếu" (nhớ lần trước, `sadcu-scref`); bật thì ẩn chip "Gõ rộng mới".
  - Bước: chạm điểm gốc (điểm đứng yên), chạm 2 điểm của một đoạn biết chiều dài (2 đầu trục, một bức tường…; có bắt điểm, rê chuột thấy nét đứt hồng ghi "Đang dài …"), rồi gõ chiều dài đúng, Enter hoặc chuột phải. Gốc trùng điểm 1 thì chạm lại đúng điểm gốc. Thay vì chạm 2 điểm có thể gõ luôn dài đang có.
  - Sau khi có đoạn: rê chuột (hay chạm điểm) cũng được, dài mới tính từ điểm gốc tới con trỏ như AutoCAD; nhãn ghi "Dài đúng … · × hệ số". Chip "Chọn lại đoạn" để chạm lại đoạn. Ctrl+Z khi đang dở là bỏ đoạn, rồi bỏ điểm gốc.
  - Hình hiện rõ trong lúc chạm điểm (không ẩn như Scale thường), chỉ ẩn khi đang xem trước. Điện thoại: lúc chạm điểm không bật bàn phím số, tới bước gõ dài đúng mới bật.
  - Chữ, leader: cỡ chữ to nhỏ theo (đúng cho file sai tỷ lệ). Dim tự đo nên ghi số mới; dim có số gõ cứng (file DXF, PDF đổi ra) mà số đó bằng số đo cũ hoặc số đo mới thì bỏ số cứng cho dim tự đo (cả Scale thường). Cỡ chữ dim, mẫu hatch theo tỷ lệ bản vẽ nên giữ như cũ. Block, cửa đổi rộng sâu như Scale thường.
  - Xong báo "Đã scale × 100: đoạn 36 thành 3600" rồi về lệnh chọn, vùng chọn giữ nguyên. Một lần là một bước hoàn tác. Scale cả file: Ctrl+A (hoặc kéo khung) rồi Scale.
  - Code ở `xformTool({ kind: 'scale' })` (`rf`, `r1`, `refL`, `rfK()`), `scDim()` trong `app.js`.
- **Mirror** (nút gương có dấu + bên trái hình đang chọn, phím I khi đang chọn), như MIRROR của AutoCAD:
  - Không thêm nút trên thanh công cụ (điện thoại đã chật). Bên trái hình đang chọn có 2 nút: nút gương thường là **lật nhanh** tại cạnh trái như cũ, nút gương có dấu + là **Mirror 2 điểm**.
  - Mirror 2 điểm: chạm điểm 1 rồi điểm 2 của trục, hoặc ấn ở điểm 1 rồi kéo luôn tới điểm 2. Trục xiên bao nhiêu cũng được. Có bắt điểm (đầu mút, trung điểm, tâm…), chip "Giữa 2 điểm"; khoá phương X, Y (F8) thì trục chỉ ngang hoặc dọc, tắt thì hít góc 15°.
  - Gõ số sau điểm 1: gõ góc trục (độ, ví dụ 45), hoặc `x,y` / `dài<góc` tính từ điểm 1.
  - Rê chuột (hay đang kéo ngón tay) là thấy bản lật xem trước, kèm nét trục và góc trục.
  - Chip "Giữ bản gốc" bật sẵn (như AutoCAD trả lời No khi hỏi xoá bản gốc). Tắt chip là lật luôn bản gốc, không để lại bản cũ. Bản lật copy ra được chọn sẵn, nằm nhóm riêng (không dính nhóm của bản gốc), không mang khoá.
  - Chữ không lật ngược (như MIRRTEXT=0): chữ vẫn đọc xuôi, lật theo tâm khung chữ nên không lệch chỗ; chữ đứng thì đọc từ dưới lên. Leader giữ vai nằm ngang. Dim lật xong số vẫn đọc xuôi.
  - Block, cửa, cửa sổ lật đúng (đổi bản lề). Cửa lật sang tường khác thì tự khoét tường đó; tắt "Giữ bản gốc" thì tường chỗ cửa cũ tự liền lại. Lật cả tường lẫn cửa thì cửa vẫn nằm trong lỗ tường mới.
  - Dim liên kết chạy theo hình bị lật (khi không giữ bản gốc). Một lần lật là một bước hoàn tác. Ctrl+Z khi đang dở là bỏ điểm 1.
  - Lật nhanh, Mirror 2 điểm đều dùng được cho nhiều hình một lúc. Nút lật nhanh vẫn ẩn với line, chữ, tường, hình tròn, rectang nguyên; nút Mirror 2 điểm chỉ ẩn khi chọn toàn dim hoặc toàn tường. Cửa đang nằm trong tường thì nút lật nhanh là đổi bản lề tại chỗ như cũ.
  - Kết thúc: chuột phải, Space hoặc Esc. Lật xong là về lệnh chọn.
  - Code ở `xformTool({ kind: 'mirror' })` và `mirEnt()` trong `app.js`, cửa dùng `doorsIntoWall()`; chữ đọc xuôi ở `transform()` trong `hinh.js`.
- **Chữ và Leader nhiều dòng:**
  - Ô gõ chữ: Enter (cả phím Return của bàn phím ảo iPad, điện thoại) là xuống dòng, không chốt chữ. Ô tự cao, tự rộng theo chữ.
  - Chốt chữ: nút Xong, bấm hay chạm ra ngoài ô, Ctrl+Enter (Cmd+Enter trên Mac), Esc hoặc Tab. Esc giờ là chốt chứ không bỏ chữ; muốn bỏ thì Ctrl+Z.
  - Dòng trống, dấu cách thừa ở cuối tự bỏ. Đang gõ dấu tiếng Việt (bộ gõ còn gạch chân) thì phím không bị bắt.
  - Chữ mới neo góc trên trái (`at: 'tl'`), điểm neo cao hơn chỗ chạm 1 chiều cao chữ: dòng đầu nằm đúng chỗ chạm như trước, dòng sau chảy xuống. Cách dòng 1,45 chiều cao chữ.
  - Leader: vai ngang nằm giữa dòng đầu, các dòng sau chảy xuống.
  - Sửa chữ (kích đúp) giữ nguyên các dòng. Chữ cũ neo đáy hay neo giữa mà đổi số dòng thì đổi sang neo trên, dòng đầu đứng yên. Ô tên phòng, nhãn m², chữ trong ký hiệu thì vẫn một dòng (Enter đổi thành dấu cách).
  - Nói thay gõ: chữ nói nối tiếp vào dòng đang gõ, không làm mất các dòng trước.
  - DXF: lưu ra MTEXT, xuống dòng là `\P`, cách dòng kiểu Exactly hệ số 0,87 (= 1,45 / 1,667 của AutoCAD) để mở bằng CAD vẫn đúng khoảng cách. Mở file DXF, DWG người khác: MTEXT có `\P` ra nhiều dòng; MTEXT có khung rộng (mã 41) mà không có `\P` thì tự ngắt dòng theo khung như AutoCAD.
  - Đậm, gạch chân: nút **B**, **U** trong ô gõ (Ctrl+B, Ctrl+U trên máy tính), áp cho cả chữ (`e.b`, `e.u`), dùng cho tên bản vẽ, tên mặt bằng, mặt đứng, chi tiết. Chữ mới nhớ kiểu lần trước. Kích đúp sửa chữ thì bật tắt đậm, gạch chân được. Cọ lăn sơn chép cả đậm, gạch chân. Ô tên phòng, nhãn m², ký hiệu không có hai nút này.
  - Lưu DXF: chữ **1 dòng ra TEXT** (nhẹ, CAD nào cũng đọc, gạch chân bằng `%%u`), chữ **nhiều dòng ra MTEXT** (gạch chân bằng `\L`). Chữ đậm dùng kiểu chữ `SAD_DAM` (font arialbd.ttf), chữ thường kiểu `Standard`. Mở file: kiểu chữ tên có BOLD hoặc `SAD_DAM`, MTEXT có `\f...|b1` thì là đậm; `%%u`, `\L` là gạch chân.
  - **Kéo khung chữ** (như bề rộng MTEXT của AutoCAD): chọn chữ (cả chữ thường, chữ mũi tên) có nút thoi hồng ở cạnh chữ (cạnh phải; chữ neo phải thì cạnh trái). Kéo vào là thu hẹp khung, chữ dài tự xuống dòng theo khung, có số rộng khung và số dòng khi kéo. Kéo ra rộng hơn dòng dài nhất là bỏ khung, chữ về một dòng như cũ. Dòng đầu đứng yên, các dòng chảy xuống.
  - Bề rộng khung lưu ở `e.tw` (mm). `e.s` chỉ giữ chỗ ấn Enter, chỗ tự ngắt thì tính lại mỗi lần vẽ (`shown()`), nên sửa chữ, đổi cỡ, đậm thì tự ngắt lại. Scale thì khung giãn theo.
  - DXF: chữ có khung luôn ra MTEXT, mã 41 là bề rộng khung. Mở file người khác: MTEXT có mã 41 thì giữ khung (`e.tw`), kéo lại được, không cắt cứng thành dòng.
  - Code ở `askText()`, `taFit()`, `newText()`, `keepTop()`, `wrapText()`, `shown()`, grip `tx-w` trong `gripApply()` trong `app.js`; ghi đọc MTEXT ở `dxf.js`.
- **Offset:**
  - Kéo tay thì làm tròn 5 ly. Bắt điểm thì lấy đúng khoảng tới điểm đó. Gõ số cũng được.
  - Hình kín: chạm cạnh để chỉ offset các cạnh đã chọn.
  - Hình kín còn có nút "Ra ngoài" và "Vào trong".
  - **Ở lại lệnh** (như AutoCAD, làm 12/12/2026): offset xong không thoát, chạm nét khác là offset tiếp cùng khoảng (chip số vẫn đổi được, chip "Kéo tự do" để kéo lại). Bắt đầu không chọn gì cũng được: chạm nét cần offset. Rê chuột lên nét là nét sáng cam. Bàn phím số chỉ tự bật lần đầu cho khỏi che bản vẽ trên điện thoại. Kết thúc: chạm chỗ trống khi đang chờ chọn nét, nút Xong, chuột phải, Space hoặc Esc; các nét vừa tạo được chọn sẵn. Mỗi lần offset là một bước hoàn tác.
  - **Hai phía** (chip "Hai phía", kiểu LISP offset hai phía, nhớ lần trước ở `sadcu-off2`): mỗi bên cách nét gốc đúng khoảng đã gõ, giữ nét gốc. Đã có khoảng thì chạm nét là ra luôn hai bên (rê chuột thấy xem trước), gõ số rồi ↵ cũng ra luôn cho nét đang chọn, hoặc chip "Offset 2 phía". Kéo tự do thì kéo ra một bên, bên kia đối xứng.
  - Code ở `offsetTool()`, `offOpp()` (điểm phía bên kia nét) trong `app.js`; khoảng dùng lần trước ở `OFFD`.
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

## Lộ trình lệnh (rà ngày 12/12/2026)

Mục tiêu: khoảng 30 lệnh 2D là đủ vẽ 90% bản vẽ kiến trúc, nội thất. Làm ít lệnh mà mượt, chạm bằng ngón tay được, hơn là nhiều lệnh. Làm xong lệnh nào thì sửa bảng này.

**Đã có, dùng tốt:** Line và Polyline (kéo một phát, chạm từng điểm, gõ số, tự nối), Rectang (bo góc, bóp méo, gõ rộng,cao), Circle (R hoặc Ø), Hatch, Chữ và Leader (có nói thay gõ), chèn Block từ thư viện và Tạo block, Move, Copy (copy nhiều lần), Xoay (có copy), Scale (hệ số hoặc gõ rộng mới), Offset, Xoá, Cọ lăn sơn, Layer, Kiểu nét, Dim thẳng và nối tiếp. Thêm ngoài danh sách: Gộp, Trừ, Cắt, Giao, Tách hình, Nhóm, Khoá, Tường.

**Có nhưng còn yếu:**
- ~~Mirror: mới lật theo trục ngang hoặc dọc, chưa có trục xiên.~~ Đã xong (12/12/2026): trục bất kỳ qua 2 điểm.
- ~~Đo: mới dùng dim để đo, chưa có đo nhanh và đo diện tích.~~ Đã xong (12/12/2026).
- ~~Dim: mới có dim thẳng, chưa có dim góc, bán kính.~~ Đã xong (12/12/2026): dim góc, bán kính, đường kính, liên kết sống.
- Sửa block (kích đúp vào block) và dim liên kết (dời hình thì dim chạy theo): **đã xong.**

**Đã làm thêm:** Trim, Stretch bằng khung, Explode và Join nhiều nét, vẽ Arc, Array lưới, tròn, theo đường, Đo nhanh và diện tích, mở thẳng DWG, Mirror trục bất kỳ, dim góc và dim bán kính, đường kính, dim nhanh cả dãy, cao độ tự đọc số, lưới trục và bóng số, tam cấp và cầu thang tự chia bậc, gióng dựng mặt cắt, mặt đứng từ mặt bằng, tường theo trục, callout trích chi tiết sống theo bản gốc, copy tăng số và đánh lại số, đám mây ghi chú, đếm block ra bảng thống kê, bảng kê lát sàn (13/12/2026), Bẻ nét gộp vào Trim (12/12/2026). Nam chốt Fillet coi như đã có. Extend làm thành chip "Kéo tới" trong Trim, phím E (13/12/2026). Chamfer gộp vào nút hồng bo góc, bo hoặc vát nhiều góc một lúc (12/12/2026).

**Chưa có:** ~~mở file DWG~~ đã xong (12/12/2026).

**Thứ tự làm tiếp:**
1. ~~**Trim.**~~ Đã xong. Lệnh dùng nhiều nhất sau line. Trên iPad, điện thoại cho vuốt ngón tay qua đoạn thừa là cắt tới chỗ giao, nhanh hơn cả CAD.
2. ~~**Extend.**~~ Đã xong: chip "Kéo tới" trong Trim, phím E, giữ Shift trong Trim (13/12/2026).
3. ~~**Fillet.**~~ Nam chốt coi như đã có. ~~Chamfer (vát)~~ đã xong, gộp vào nút hồng bo góc.
4. ~~**Stretch bằng khung.**~~ Đã xong. Kéo khung cắt qua cụm rồi kéo dài: tủ bếp, tủ áo đổi kích thước mà giữ nguyên cánh, tay nắm. Đây là việc ae nội thất làm nhiều nhất.
5. ~~**Explode và Join nhiều nét.**~~ Đã xong. Cần ngay khi mở file DXF người khác gửi: phá block, phá polyline để sửa, rồi nối lại.
6. ~~**Vẽ Arc.**~~ Đã xong. Ba điểm, tâm, hoặc hai đầu + R. Cho cung bàn, quầy bar, tường cong.
7. ~~**Array theo số.**~~ Đã xong. Lưới hàng cột, tròn, theo đường; gõ số bản và khoảng cách, hoặc chia đều trong một đoạn (nan lam, ô tủ, bậc thang).
8. ~~**Đo nhanh và diện tích.**~~ Đã xong. Chạm hai điểm ra khoảng cách, chạm vào vùng kín ra m², cộng dồn nhiều phòng, ghi nhãn tên phòng + m² tự đổi theo tường. Hợp lúc đi công trường, báo giá.
9. ~~**Mở DWG.**~~ Đã xong. Dùng chung `libredwg` của COICAD (`coicad/lib`) để mở thẳng DWG ở luồng nền, khỏi đổi sang DXF.
10. ~~Mirror trục xiên~~ đã xong (12/12/2026). ~~Dim góc, dim bán kính~~ đã xong (12/12/2026).

## Lộ trình vẽ nhanh kiểu YQArch, LISP (rà ngày 12/12/2026)

Làm sau khi xong lộ trình lệnh ở trên. Nguồn: các lệnh của YQArch (trục `ax`, tường `ww`, cửa tự khoét `AD`, cầu thang `HJ`, dim nhanh `ddQ`, cộng diện tích `MJ`), các bộ LISP ae Việt Nam dùng nhiều (ghi diện tích phòng bằng field, cộng chiều dài, copy tăng số `C+`, đếm block `TKB`, lưới trục `DGRID`, offset hai phía, gióng `XLINE`), và các clip mẹo vẽ nhanh. Ảnh mặt cắt nhà 1 tầng Nam gửi là đúng kiểu bản vẽ cần nhanh: dim chuỗi ba tầng, trục A–D có bóng, cao độ ±0.000, -0.770, +3.520, +4.100, +7.502, nền lệch cốt, tam cấp 4 bậc 350, mái ngói, hatch đất.

Nhận xét chung: ae nhanh không phải nhờ vẽ nét nhanh, mà nhờ **khỏi phải vẽ phần ghi chú lặp lại** (dim, trục, cao độ, diện tích, số thứ tự) và **khỏi phải tính** (chia bậc, cao độ, m²). SADCU đã có nền tốt: dim liên kết, ký hiệu cao độ và trục trong thư viện ký hiệu, Array, tường tự hatch, cửa tự khoét. Việc còn lại là cho các ký hiệu đó **tự đọc số từ bản vẽ**.

**Thứ tự đề xuất:**
1. ~~**Dim nhanh cả dãy (kiểu QDIM, `ddQ`).**~~ Đã xong (12/12/2026): chip "Dãy" trong lệnh Dim, xem mục Dim nhanh cả dãy ở trên. Bật lệnh rồi kéo một nét cắt ngang qua dãy tường, trục, cửa: ra luôn chuỗi dim tại mọi chỗ nét cắt qua cạnh, kèm dim tổng ở ngoài. Có nút chọn tầng: chi tiết (mép tường, cửa), trục, tổng; bật cả ba là ra ba hàng dim xếp đều như ảnh. Chân dim gắn vào điểm của hình nên tường đổi là dim chạy theo (dùng lại dim liên kết). Trên điện thoại, iPad chỉ một lần vuốt, giống Trim.
2. ~~**Cao độ tự đọc số.**~~ Đã xong (12/12/2026): chip "Cao độ" trong lệnh Dim, xem mục Cao độ tự đọc số ở trên. Đặt mốc ±0.000 một lần (chạm điểm hoặc chạm một nét ngang). Ký hiệu cao độ đặt ở đâu thì tự ghi chênh Y so với mốc, đổi ra mét, có dấu +, -. Dời ký hiệu, kéo grip, Stretch nền thì số tự đổi. Ghi được nhiều ký hiệu một lượt bằng cách chạm liên tiếp lên các mặt sàn, mái, nền. Đây là đúng phần khung đỏ trong ảnh Nam gửi.
3. ~~**Lưới trục và số trục (`ax`, `DGRID`).**~~ Đã xong (12/12/2026): chip "Lưới trục" trong lệnh Dim, phím G, xem mục Lưới trục và bóng số ở trên. Gõ chuỗi khoảng cách như `4000,1600,3960,3650` cho phương ngang và một chuỗi cho phương dọc: ra trục nét chấm gạch, bóng tròn tự đánh A, B, C… và 1, 2, 3…, kèm một hàng dim trục. Kéo một trục thì dim trục chạy theo. Đổi chiều đánh (A từ trái hay từ phải) bằng một nút, vì ảnh mặt cắt đánh D, C, B, A từ trái.
4. **Diện tích phòng (`MJ`, LISP ghi diện tích bằng field).** Gộp vào mục "Đo nhanh và diện tích" ở trên: chạm vào lòng phòng (vùng kín tạo bởi tường) là ra nhãn tên phòng và m², dùng ô `o-phong` có sẵn trong ký hiệu. Tường đổi thì m² tự tính lại. Chọn nhiều phòng thì hiện tổng m² để báo giá.
5. ~~**Cầu thang và tam cấp (`HJ`).**~~ Đã xong (12/12/2026): thư viện → Cửa, thang, phím H, xem mục Tam cấp và cầu thang ở trên. Tự chia bậc theo 2h + b, mặt bằng và mặt cắt, thang 1 vế, chữ L, chữ U có chiếu nghỉ, kéo nút là chia lại, dim kèm tự đổi số, lưu DXF vẫn sống.
6. ~~**Gióng dựng mặt cắt, mặt đứng từ mặt bằng (`XLINE`).**~~ Đã xong (12/12/2026): chip "Gióng" trong lệnh Dim, phím Y, xem mục Gióng dựng mặt cắt ở trên. Chọn mặt bằng, bấm "Gióng": từ mọi mép tường, cửa thả đường gióng thẳng xuống vùng vẽ mặt cắt; đường ngang theo các cao độ đã đặt (nền, sàn, đáy dầm, mái). Vẽ đè lên rồi Trim bằng một lần vuốt. Đường gióng nằm layer riêng, tắt một nút là ẩn.
7. ~~**Tường đôi theo trục (`ww`, MPL, offset hai phía).**~~ Đã xong (12/12/2026): phím W, xem mục Tường theo trục ở trên. Chạm theo trục, chọn dày 110, 220: ra tường hai mép đều hai bên trục, chỗ giao chữ T, chữ L tự nối liền và hatch, cửa vẫn tự khoét. Hiện tường vẽ bằng polyline kín nên vẽ nhà cả dãy còn chậm.
8. ~~**Copy tăng số (`C+`).**~~ Đã xong (12/12/2026): chip "Copy tăng số", "Đánh lại số" khi chọn món có số, xem mục Copy tăng số ở trên. Copy tag, số trục, số phòng, số cửa D1, D2… thì số tự tăng. Dùng chung với Copy nhiều lần và Array.
9. ~~**Đếm block, bảng cửa (`TKB`, `MCB`).**~~ Đã xong (12/12/2026): chip "Đếm block" trong lệnh Dim, phím P, xem mục Đếm block và bảng thống kê ở trên. Chọn vùng là ra bảng đếm theo tên block (ghế, cửa D1 900, cửa sổ…), chèn bảng vào bản vẽ hoặc chép ra để báo giá.
10. **Để sau:** dựng mặt đứng cửa từ cửa mặt bằng (`adE`, `wdE`), hatch mái ngói và đất có sẵn mẫu, khung tên theo khổ và tỷ lệ (đi cùng việc in theo tỷ lệ), gom chữ, dim ra bảng.

**Cách làm hợp với điện thoại, iPad:** mỗi món phải xong bằng một lần vuốt hoặc vài lần chạm, số gõ trên thanh nhập số có sẵn. Ưu tiên "tự đọc từ bản vẽ" (dim, cao độ, m² tự đổi) hơn là hộp thoại nhiều ô như YQArch, vì gõ nhiều ô trên điện thoại rất mệt.

## Xuất ảnh, PDF, lưu DXF (Nam chốt 13/12/2026)

- Menu "Xuất ảnh, PDF" và "Lưu DXF" (cả Ctrl+S, Ctrl+P) mở chung một hộp: bên trái xem trước, bên phải tuỳ chọn. Xem trước vẽ bằng đúng hàm vẽ ra file (`xRender`), chỉ khác độ nét. Điện thoại: xem trước ở trên, tuỳ chọn cuộn ở dưới. Nút ⤢ là xem to. Enter là xuất, Esc, chuột phải ngoài hộp là đóng.
- Định dạng: PNG, JPG, PDF (ảnh nét căng nén không mất nét, nhiều trang trong một file), DXF.
- Vùng xuất: Cả bản vẽ (bỏ nét lạc ở rất xa như phím Vừa màn hình), Đang nhìn, Đang chọn (khi có chọn), Kéo khung (lệnh `xwin`: kéo hoặc chạm 2 góc, có bắt điểm; chuột phải, Esc là quay lại hộp; cắt gọn như PLOT Window), Theo khung bản vẽ (tự tìm khung A4…A0 vẽ bằng rectang, polyline kín 4 đỉnh, hoặc block tên có khung/frame/border/title/A3… của file DWG; khung trong nằm trong khung ngoài thì bỏ; nhiều khung là nhiều trang, đọc từ trên xuống, trái sang phải).
- Khổ giấy: Tự chọn, A4, A3, A2, A1, A0. Hướng: Tự động, Ngang, Dọc. Tỷ lệ: Vừa khổ, 1/20 … 1/200 và tỷ lệ đang dùng; khung bản vẽ có thêm "Theo khung" (khung đúng khổ A ở tỷ lệ chuẩn thì in đúng khổ, đúng tỷ lệ đó, trùng nhiều cách như A3 1/50 = A1 1/25 thì ưu tiên tỷ lệ đang dùng rồi A3). Tự chọn khổ mà không khổ nào vừa ở tỷ lệ đó thì thu vừa A1 và báo; chọn khổ cố định mà vượt khổ thì báo phần ngoài bị cắt.
- Khung tên SADCU: Có, Không (theo khung bản vẽ thì mặc định Không vì khung đã có khung tên, giấy sát khung). Nền Trắng, Đen. Màu nét: Màu, Trắng đen (như monochrome.ctb: nét màu nào cũng ra đen). Độ nét 100, 150, 200, 300 dpi (điện thoại, iPad tối đa 16 triệu điểm ảnh một trang, máy tính 36 triệu, tự hạ dpi và báo).
- Nét in theo bề dày mm giấy (`V.lwmm`), chữ, dim giữ cỡ thật trong bản vẽ.
- Lưu DXF: lấy hình nằm trong hoặc chạm khung (như kéo chọn phải sang trái); đang chọn mà bấm Lưu DXF thì mặc định là Đang chọn; theo khung bản vẽ thì mỗi khung một file.
- Tuỳ chọn nhớ ở `sadcu-xuat`. Code ở `xOpen()`, `xUi()`, `xRegions()`, `xLayout()`, `xRender()`, `xFrames()`, `xPdf()`, `xwinTool()` trong `app.js`; `saveDxf(list, name)` lưu một phần bản vẽ.
