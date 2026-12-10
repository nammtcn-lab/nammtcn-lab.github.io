# Thư viện đọc DWG/DXF

- `dist/libredwg-web.js`, `wasm/libredwg-web.js`, `wasm/libredwg-web.wasm` lấy nguyên từ gói npm
  [`@mlightcad/libredwg-web`](https://github.com/mlightcad/libredwg-web) bản 0.9.10, dựng từ
  [GNU LibreDWG](https://www.gnu.org/software/libredwg/). Giấy phép: GPL-3.0.
- Muốn nâng cấp: `npm i @mlightcad/libredwg-web@latest` rồi chép lại 3 file trên, giữ nguyên cấu trúc thư mục
  (file `dist` gọi `../wasm/libredwg-web.js`).

## pdf.js (lib/pdfjs)
pdfjs-dist 4.10.38, bản legacy (pdf.min.mjs, pdf.worker.min.mjs) + cmaps. Apache-2.0, xem lib/pdfjs/LICENSE. Chỉ tải khi mở file PDF (js/pdf-dxf.js).
