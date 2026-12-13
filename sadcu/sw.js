// Lưu sẵn app để mở nhanh và vẽ được khi mất mạng.
const CACHE = 'sadcu-v110';
const FILES = ['./', 'index.html', 'sadcu.css?v=110', 'js/app.js?v=110', 'js/hinh.js', 'js/dien-tich.js', 'js/thu-vien.js', 'js/ky-hieu.js', 'js/thu-vien-cad.js', 'js/thu-vien-tbt.js', 'js/khoi.js', 'js/thang.js', 'js/hatch.js', 'js/hatch-pat.js', 'js/tbt-ve.js', 'js/tbt-dong.js', 'js/polygon-clipping.min.js', 'js/dxf.js', 'js/doc-dwg.js', 'js/bang-ma.js', 'js/qrcode.mjs', 'manifest.webmanifest', 'anh/icon-192.png', 'anh/logo.svg', 'anh/logo-trong.svg', 'anh/favicon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith('sadcu')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    // bộ đọc DWG dùng chung với coicad (coicad/lib): tải lần đầu mở DWG rồi giữ lại, mất mạng vẫn mở được
    if (r.ok && (url.pathname.includes('/sadcu/') || url.pathname.includes('/coicad/lib/'))) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  })));
});
