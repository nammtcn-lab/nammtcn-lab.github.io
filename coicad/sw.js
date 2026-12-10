// Lưu sẵn app + bộ đọc DWG để lần sau mở nhanh và dùng được khi mất mạng.
const CACHE = 'coicad-v34';
const FILES = [
  './', 'index.html', 'coicad.css?v=34', 'js/app.js?v=34', 'js/tho-doc.js?v=23', 'js/dung-hinh.js?v=23', 'js/bang-ma.js', 'lib/qrcode.mjs', 'js/ngon-ngu.js?v=3', 'js/pdf-dxf.js?v=1',
  'lib/dist/libredwg-web.js', 'lib/wasm/libredwg-web.js', 'lib/wasm/libredwg-web.wasm',
  'manifest.webmanifest', 'anh/icon-192.png', 'anh/nam-chan-dung.png', 'anh/hocnghenoithat.png', 'anh/song-cong-rong.svg',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && (k.startsWith('coicad') || k.startsWith('xem-cad'))).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // trang chính: ưu tiên mạng để luôn có bản mới; còn lại: ưu tiên bộ nhớ
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok && url.pathname.includes('/coicad/')) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  })));
});
