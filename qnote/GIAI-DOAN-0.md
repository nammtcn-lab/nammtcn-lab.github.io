# NAM Note – Giai đoạn 0: Kiểm chứng kỹ thuật

> **Cập nhật 29/11/2026 – Nam chốt: làm WEB APP (PWA) trước**, giao diện sáng theo EasyPlan, thanh trên: Thêm ảnh · Cắt · Mũi tên · Khoanh · Chữ · Gửi/Lưu.
> Nhận ảnh bằng cách chọn từ album (không qua Share Extension) → không cần tài khoản Apple, không cần cloud build.
> Phần Share Extension/Expo bên dưới giữ lại làm tham khảo nếu sau này muốn làm app native.
>
> Trạng thái cũ: **đề xuất, chưa viết mã ứng dụng**. Tài liệu này trả lời 5 câu hỏi của Giai đoạn 0
> và đặt điều kiện "đi tiếp / dừng lại" trước khi làm MVP.

---

## 0. Tóm tắt nhanh

| Câu hỏi | Kết luận |
|---|---|
| Làm Share Extension được không khi chỉ có Windows? | **Được**, qua Expo + EAS Build. Extension do config plugin sinh ra lúc build trên máy Mac của EAS, mình không cần Xcode. |
| App Groups có cấu hình được không? | **Được**, khai báo trong `app.json`; EAS tự tạo identifier + provisioning profile cho cả app chính và extension. |
| Ký và cài riêng lên iPhone/iPad được không? | **Được** với Apple Developer Program trả phí (99 USD/năm), cài kiểu Ad Hoc (EAS "internal distribution") hoặc TestFlight. **Không** làm được với Apple ID miễn phí qua cloud build. |
| Share Extension có tự mở app chính không? | **Không được đảm bảo.** Apple không cung cấp API chính thức cho việc này. Có cách "lách" đang chạy được, nhưng mình thiết kế sao cho **nếu cách lách hỏng thì app vẫn dùng được** (hộp "Ảnh mới" khi mở app). |
| Máy tính bàn dùng thế nào? | Chạy **bản web** của cùng trình chỉnh sửa, đặt trên GitHub Pages (giống EasyPlan). Dán ảnh bằng Ctrl+V / kéo thả, xuất ra clipboard hoặc tải về. |

---

## 1. Kiến trúc kỹ thuật đề xuất

### 1.1 Sơ đồ khối

```
┌──────────────────────── Một mã nguồn TypeScript (repo nam-note) ────────────────────────┐
│                                                                                         │
│   ┌──────────────────────────────┐                                                      │
│   │  Trình chỉnh sửa (Editor)    │  ← React DOM + HTML Canvas, file có 'use dom'         │
│   │  mũi tên · khung · chữ · bút │    • iOS/iPadOS: chạy trong WebView do Expo quản lý   │
│   │  undo/redo · zoom/pan        │    • Desktop: chạy thẳng trên trình duyệt             │
│   └──────────────┬───────────────┘                                                      │
│                  │ props / callback (ảnh vào, ảnh xuất ra, JSON chú thích)              │
│   ┌──────────────┴───────────────┐            ┌──────────────────────────────┐          │
│   │  Lớp app (React Native/Expo) │            │  Lớp web (desktop)           │          │
│   │  expo-share-intent (nhận ảnh)│            │  dán / kéo thả / chọn file   │          │
│   │  expo-sqlite (dữ liệu)       │            │  IndexedDB (dữ liệu)         │          │
│   │  expo-file-system (ảnh)      │            │  copy clipboard / tải PNG    │          │
│   │  expo-media-library (Photos) │            └──────────────────────────────┘          │
│   │  expo-sharing (Share Sheet)  │                                                      │
│   └──────────────┬───────────────┘                                                      │
└──────────────────┼──────────────────────────────────────────────────────────────────────┘
                   │
         ┌─────────┴──────────┐
         │  Share Extension   │  Swift, sinh ra bởi config plugin, KHÔNG chạy React Native
         │  (App Group)       │  → nhẹ, nhanh, không vượt giới hạn RAM của extension
         └────────────────────┘
```

### 1.2 Các lựa chọn và lý do

| Thành phần | Chọn | Lý do | Phương án dự phòng |
|---|---|---|---|
| Khung app | **Expo (SDK mới nhất) + TypeScript, Continuous Native Generation (prebuild)** | Thư mục `ios/` không cần commit, được sinh lại mỗi lần build → phù hợp người không có Mac. EAS lo toàn bộ chứng chỉ. | Bare React Native (chỉ khi plugin không đủ) |
| Nhận ảnh | **`expo-share-intent`** (config plugin) | Đã đóng gói sẵn Share Extension Swift + App Group + URL scheme, nhận nhiều ảnh, chạy được với EAS. Mình ít phải viết native → ít phải debug native khi không có Mac. | Tự viết extension Swift bằng `@bacons/apple-targets` |
| Trình chỉnh sửa | **HTML Canvas trong Expo DOM component** (`'use dom'`) | Một mã editor chạy giống hệt trên iPhone, iPad và máy tính. Ô nhập chữ nhiều dòng dùng `<textarea>` thật → gõ tiếng Việt, xuống dòng tự nhiên. Có thể thử editor ngay trên trình duyệt, không cần chờ build. | `@shopify/react-native-skia` (cũng có bản web) nếu WebView chậm/khựng khi vẽ |
| Mô hình dữ liệu chú thích | JSON, **toạ độ tính theo pixel ảnh gốc** | Zoom/pan chỉ là phép biến đổi hiển thị; khi xuất, vẽ lại đúng toạ độ lên canvas bằng kích thước ảnh gốc → nét không bị lệch, độ phân giải giữ nguyên. | – |
| Lưu dữ liệu | `expo-sqlite`: bảng `notes(id, created_at, original_path, export_path, thumb_path, annotations_json)` | Đơn giản, đủ cho Giai đoạn 2 (danh sách ảnh đã chú thích). | – |
| Lưu ảnh | `expo-file-system`: `originals/`, `exports/`, `thumbs/` trong thư mục Documents của app | Ảnh gốc không bao giờ bị ghi đè. | – |
| Lưu vào Photos | `expo-media-library` (`saveToLibraryAsync`, quyền "chỉ thêm ảnh") | Đây là PhotoKit bọc sẵn; không cần đọc thư viện ảnh của Nam. | – |
| Chia sẻ đi | `expo-sharing` (iOS Share Sheet) | Zalo, Claude, ChatGPT… đều có trong Share Sheet. | – |
| Build | **EAS Build** (máy Mac trên cloud của Expo) | Build từ Windows bằng `eas build -p ios`. | Codemagic / GitHub Actions macOS |
| Cập nhật nhanh | **Development build** + Metro trên Windows; sau này dùng **EAS Update** | Chỉ build lại trên cloud khi đổi phần native. Đổi giao diện/JS thì reload ngay trên iPhone. | – |
| Desktop | `expo export -p web` → đưa lên `nammtcn-lab.github.io/nam-note/` | Giống cách EasyPlan đang chạy, miễn phí. | – |

### 1.3 Vì sao không làm PWA thuần (như EasyPlan)?

PWA trên iPhone **không xuất hiện trong Share Sheet** (Safari iOS không hỗ trợ Web Share Target).
Tức là luồng "chụp màn hình → Chia sẻ → NAM Note" bắt buộc phải có app native. Nhưng nhờ kiến trúc trên,
bản web vẫn có thể dùng tạm trên iPhone/iPad (chọn ảnh từ Photos → chú thích → `navigator.share` gửi Zalo)
trong lúc chờ bản native.

---

## 2. Đánh giá tính khả thi: Share Extension trên Windows + Cloud Build

### 2.1 Những gì chắc chắn làm được
- Tạo Share Extension mà không mở Xcode: config plugin chèn target extension vào project lúc `prebuild` trên máy EAS.
- App Group (`group.<bundle-id>`) cho cả 2 target.
- EAS tự sinh và quản lý: Distribution Certificate, 2 provisioning profile (app + extension). Cần khai báo extension trong
  `extra.eas.build.experimental.ios.appExtensions` để EAS biết mà tạo profile.
- Cài lên máy qua đường link/QR do EAS tạo (Ad Hoc), không cần cắm cáp, không cần iTunes.

### 2.2 Giới hạn của iOS ảnh hưởng tới trải nghiệm (nói thẳng)

| # | Giới hạn | Ảnh hưởng | Cách xử lý |
|---|---|---|---|
| 1 | App bên thứ ba **không thể tự mở** khi người dùng chụp màn hình | Luôn phải: chạm ảnh xem trước → Chia sẻ → NAM Note | Ghim NAM Note lên đầu hàng app trong Share Sheet (làm 1 lần) |
| 2 | Share Extension **không có API chính thức** để mở app chính | Cách "lách" (gọi `openURL` qua responder chain) đang được thư viện dùng, nhưng Apple có thể chặn ở bản iOS sau | Thiết kế "an toàn khi hỏng": extension luôn lưu ảnh vào App Group trước; nếu không mở được app thì báo "Đã nhận – mở NAM Note để chú thích"; app khi mở sẽ tự hiện ảnh mới nhất |
| 3 | Extension bị giới hạn RAM (khoảng ~120 MB) | Không được giải mã/xử lý ảnh lớn trong extension | Extension chỉ **chép file**, không vẽ, không chạy React Native |
| 4 | Ảnh từ Photos có thể là HEIC, ảnh 48MP rất lớn | Canvas trong WebView có giới hạn diện tích | App chính đọc kích thước; hiển thị bản thu nhỏ để vẽ, khi xuất vẽ lên kích thước gốc (giới hạn trần, ví dụ cạnh dài 8192px, sẽ kiểm chứng) |
| 5 | Expo Go không chạy được extension | Phải dùng development build | Đã tính trong kế hoạch |
| 6 | Bản cài Ad Hoc gắn với chứng chỉ + tư cách thành viên Apple | Hết hạn hoặc ngừng gia hạn membership → app **không mở được nữa** | Ghi lịch gia hạn; build lại mỗi năm (mất ~20 phút) |
| 7 | Mỗi thiết bị mới phải đăng ký UDID rồi ký lại | Thêm máy = thêm 1 lần build/ký lại | `eas device:create` + `eas build:resign` (hoặc dùng TestFlight) |

### 2.3 Phân phối – so sánh

| Cách | Cần gì | Thời hạn | Hợp với Nam? |
|---|---|---|---|
| Apple ID miễn phí + Xcode | **Bắt buộc có Mac**, cài lại mỗi 7 ngày, giới hạn 3 app | 7 ngày | ❌ Không có Mac |
| **Ad Hoc (EAS internal distribution)** | Developer Program, đăng ký UDID (tối đa 100 iPhone + 100 iPad/năm) | Đến khi profile/chứng chỉ hết hạn (~1 năm) | ✅ **Khuyến nghị chính** |
| TestFlight (kiểm thử nội bộ) | Developer Program, tạo app trên App Store Connect, không cần duyệt cho tester nội bộ | Mỗi bản build sống 90 ngày | ✅ Dự phòng, tiện khi thêm máy |
| App Store | Duyệt | – | ❌ Không cần |

**Không hứa:** cài 1 lần dùng mãi. Thực tế là **gia hạn 99 USD/năm + build lại mỗi năm**.

---

## 3. Tài khoản, chứng chỉ, dịch vụ cần chuẩn bị

| # | Việc | Chi phí | Ghi chú |
|---|---|---|---|
| 1 | **Apple Developer Program** (cá nhân) | 99 USD/năm | Đăng ký bằng Apple ID của Nam, bật xác thực 2 lớp. Duyệt có thể mất 1–2 ngày. |
| 2 | **Tài khoản Expo** (expo.dev) | Miễn phí | Gói Free giới hạn số lượt build iOS/tháng và xếp hàng chậm hơn; Giai đoạn 0 đủ dùng. |
| 3 | Node.js LTS + `npm i -g eas-cli` trên Windows | Miễn phí | |
| 4 | Repo GitHub riêng **`nam-note`** (private) | Miễn phí | Không để mã app trong repo website; repo website chỉ nhận bản web đã build. |
| 5 | Đặt tên định danh (đề xuất) | – | App: `vn.hocnghenoithat.namnote` · Extension: `vn.hocnghenoithat.namnote.share` · App Group: `group.vn.hocnghenoithat.namnote` · URL scheme: `namnote` |
| 6 | Bật **Developer Mode** trên iPhone/iPad (iOS 16+) | – | Settings → Privacy & Security → Developer Mode |
| 7 | Đăng ký UDID từng máy | – | `eas device:create` → mở link trên máy → cài profile tạm |

Chứng chỉ (Distribution Certificate) và Provisioning Profile: **để EAS tự tạo** khi chạy `eas build` lần đầu
(EAS hỏi đăng nhập Apple ID). Nam không cần tự tạo trên trang developer.apple.com.

---

## 4. Sơ đồ luồng nhận ảnh và chuyển dữ liệu

```mermaid
sequenceDiagram
    actor Nam
    participant iOS as iOS (Ảnh chụp màn hình / Photos)
    participant Ext as Share Extension (Swift)
    participant AG as App Group container
    participant App as NAM Note (app chính)
    participant Ed as Editor (Canvas)

    Nam->>iOS: Chụp màn hình → chạm ảnh xem trước → Chia sẻ
    Nam->>iOS: chọn NAM Note
    iOS->>Ext: NSExtensionItem (1..n ảnh, NSItemProvider)
    Ext->>AG: Chép file ảnh + ghi danh sách (batch id, đường dẫn, thời gian)
    alt Mở app được (cách lách openURL)
        Ext->>App: mở URL namnote://...
    else Không mở được
        Ext-->>Nam: "Đã nhận ảnh – mở NAM Note để chú thích"
        Nam->>App: tự mở app
    end
    App->>AG: Đọc batch mới chưa xử lý
    App->>App: Chuyển ảnh vào Documents/originals, tạo bản ghi SQLite, xoá bản trong App Group
    App->>Ed: Mở ảnh đầu tiên (ảnh hiển thị + kích thước gốc)
    Nam->>Ed: Mũi tên / khung / chữ / bút
    Ed->>App: JSON chú thích (tự lưu)  +  ảnh xuất PNG/JPEG kích thước gốc
    App->>iOS: Lưu vào Photos  hoặc  Share Sheet → Zalo / Claude / ChatGPT
```

Nguyên tắc dữ liệu:
- App Group chỉ là **hộp thư tạm**. App chính lấy xong thì dọn.
- Ảnh gốc ở `originals/` **không bao giờ bị sửa**.
- Chú thích lưu dạng JSON → mở lại vẫn sửa được (Giai đoạn 2).
- Ảnh xuất là bản sao, vẽ lại từ ảnh gốc + JSON.

---

## 5. Kế hoạch prototype kiểm chứng (Giai đoạn 0)

Mỗi bước kiểm thử độc lập, có tiêu chí đạt/không đạt. **Bước nào trượt thì dừng lại bàn phương án, chưa làm tiếp.**

| Bước | Nội dung | Ai làm | Tiêu chí đạt |
|---|---|---|---|
| **P0.1** Ký & cài | App Expo trắng ("Hello NAM Note"), `eas build --profile development -p ios`, cài qua link lên iPhone + iPad | Claude viết cấu hình, Nam chạy lệnh đăng nhập Apple/Expo | App mở được trên cả 2 máy; Metro trên Windows reload được JS |
| **P0.2** Share Extension + App Group | Thêm `expo-share-intent`, App Group, URL scheme. App chỉ hiện: số ảnh, tên file, kích thước, loại file | Claude | NAM Note có trong Share Sheet; nhận đúng ảnh từ **ảnh chụp màn hình** và từ **Photos (chọn 3–5 ảnh)**; ảnh HEIC và ảnh 48MP không làm crash extension |
| **P0.3** Mở app từ extension | Đo hành vi trên iOS hiện tại của Nam (iPhone và iPad) | Nam thử, báo kết quả | Ghi nhận: tự mở được / không. Nếu không → xác nhận luồng dự phòng "mở app thấy ảnh mới" chạy ổn |
| **P0.4** Spike editor | DOM component canvas: hiện ảnh, **vẽ 1 mũi tên**, pinch zoom/pan, xuất PNG đúng kích thước gốc, Lưu Photos, Share → Zalo. Cùng mã chạy trên trình duyệt máy tính | Claude (thử trước trên trình duyệt ở đây) | Vẽ mượt bằng ngón tay và Apple Pencil; ảnh xuất đúng độ phân giải; gửi Zalo được. Nếu khựng → chuyển sang Skia trước khi làm MVP |
| **P0.5** Chốt | Tổng hợp kết quả, cập nhật tài liệu này | Claude + Nam | Quyết định "đi tiếp MVP" hoặc đổi phương án |

Ước lượng số lượt build cloud cho Giai đoạn 0: khoảng 3–6 bản (phần lớn thay đổi về sau chỉ là JS, không cần build lại).

### Những thứ cố ý **chưa** làm ở Giai đoạn 0
Hình chữ nhật, chữ, bút vẽ, undo/redo, SQLite, danh sách ảnh – để cho MVP sau khi P0.1–P0.4 đạt.

---

## 6. Tham chiếu giao diện Zalo (từ ảnh Nam gửi) → bố cục NAM Note

### 6.1 Những gì Zalo làm tốt, mình giữ lại
- Ảnh chiếm gần trọn màn hình, thanh công cụ là **một hàng icon trắng trên nền tối**, không có chữ.
- Hộp chữ: **nền cam, chữ đen, bo góc lớn, đệm rộng** → đọc rõ trên ảnh phức tạp. Đây chính là kiểu mặc định của NAM Note.
- Nét vẽ màu đỏ, đủ dày, khung chữ nhật chỉ có viền đỏ.
- Nút **Gửi tròn, to, góc dưới phải** → ngón cái chạm trúng ngay.
- Có lựa chọn **HD** khi gửi.

### 6.2 Những gì đổi cho phù hợp công việc thi công nội thất
| Zalo | NAM Note | Lý do |
|---|---|---|
| Cắt ảnh, sticker, emoji | **Bỏ** | Không cần để trao đổi công việc |
| (không có) mũi tên, khung chuẩn | **Thêm** mũi tên, hình chữ nhật | Chỉ đúng vị trí lỗi, khoanh vùng hạng mục |
| Không thấy nút hoàn tác trên thanh | **Hoàn tác / Làm lại luôn hiện** | Vẽ tay hay lỡ tay |
| Ô "Nhập mô tả" + gửi trong Zalo | Nút **Gửi** mở Share Sheet iOS, nút phụ **Lưu Photos** | Gửi được sang Zalo, Claude, ChatGPT… |
| Nét vẽ tay lấn chữ khó đọc | Nét có **viền trắng mảnh** (tuỳ chọn) | Nổi trên cả nền trắng lẫn nền tối |

### 6.3 Phác bố cục màn hình chỉnh sửa (iPhone, dọc)

```
┌─────────────────────────────────────────┐
│  ✕    ↶  ↷     ➚   ▭   Aa   ✎        ✓  │  ← thanh trên: đóng · hoàn tác/làm lại · 4 công cụ · xong
├─────────────────────────────────────────┤
│                                         │
│                                         │
│              ẢNH (vừa màn hình,          │
│           chụm 2 ngón để zoom/kéo)       │
│                                         │
│                                         │
├─────────────────────────────────────────┤
│  ● ● ● ● ● ● ●     ━ ━━ ━━━             │  ← tùy chọn theo công cụ: 7 màu nhanh + 3 độ dày
│  [Viền | Tô nền]   Mờ ▬▬▬▬○──           │     (dòng 2 chỉ hiện khi cần: khung / chữ)
├─────────────────────────────────────────┤
│  [⤓ Lưu Photos]   [HD]            (➤)   │  ← khu kết thúc: lưu · chất lượng · GỬI (Share Sheet)
└─────────────────────────────────────────┘
```

- Chưa chọn công cụ: chạm vào đối tượng đã vẽ để **chọn → kéo di chuyển / nút 🗑 xoá**.
- Chọn **Aa**: chạm vào ảnh → hiện hộp chữ cam, bàn phím bật lên ngay.
- Bảng màu nhanh đề xuất: đỏ, cam, vàng, xanh lá, xanh dương, đen, trắng.
- iPad / máy tính: cùng bố cục, thanh công cụ giữ ở trên – dưới, ảnh rộng hơn.

> Lưu ý riêng tư: ảnh tham chiếu có tên, số điện thoại, địa chỉ thật → **không đưa ảnh này vào repo**
> (repo website là công khai). Khi cần ảnh thử, dùng ảnh không có thông tin cá nhân.
