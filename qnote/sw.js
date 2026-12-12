// Quicknote – chạy được khi không có mạng. Đổi VERSION mỗi lần cập nhật app.
const VERSION = 'qnote-76';
const ASSETS = ['./', './index.html', './app.css?v=56', './app.js?v=66', './i18n.js?v=5', './qrcode.mjs', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './anh/nam-chan-dung.png', './anh/vd-zalo.jpg', './anh/vd-quicknote.jpg', './icon-maskable-512.png', './apple-touch-icon.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Trang chính: lấy bản mới trên mạng trước (để luôn thấy bản cập nhật), mất mạng mới dùng bản lưu
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => caches.match('./index.html'))));
});
