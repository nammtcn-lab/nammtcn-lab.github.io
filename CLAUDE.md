# CLAUDE.md — www.hocnghenoithat.vn

Web tĩnh của Nam (GitHub Pages). Merge vào `main` là lên web sau khoảng 1 phút.

## Ảnh chụp app đặt trong khung điện thoại (Nam góp ý 20/12/2026)

- Ảnh điện thoại phải **đúng tỷ lệ màn hình thật**: chụp ở viewport **390×844** (iPhone), lưu ảnh **720×1558** (tỷ lệ ~19,5:9), giống ảnh EasyPlan ở `ve-hien-trang/anh/dt-*.jpg`.
- Không dùng `devices['iPhone 13']` của Playwright nguyên trạng: preset đó bỏ thanh trình duyệt nên viewport chỉ còn 390×664, ảnh ra bị lùn, đặt vào khung `.vht-phone` nhìn sai tỷ lệ. Nếu dùng preset thì ghi đè `viewport: { width: 390, height: 844 }`.
- Ghi đúng `width="720" height="1558"` trên thẻ `<img>`.
- Ảnh máy tính / iPad đặt trong `.vht-tab`: chụp 1280×720 hoặc 1280×800 (deviceScaleFactor 1.5), lưu rộng 1600.
- Trước khi báo xong: chụp lại trang ở cả máy tính và điện thoại, nhìn khung điện thoại có giống EasyPlan không.

## Trang giới thiệu app

Khuôn chung là `ve-hien-trang/index.html` + `ve-hien-trang/ve-hien-trang.css`. Trang mới (`tap-bo-tri/`, `gioi-thieu-coicad/`) dùng lại CSS đó, chỉ đổi màu trong thẻ `<style>`.
