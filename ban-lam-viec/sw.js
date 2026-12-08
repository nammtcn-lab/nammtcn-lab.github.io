// Lưu sẵn khung trang để mở nhanh, mất mạng vẫn mở được và nghe nhạc đã lưu
const BAN = 'trang-nha-v12';
const FILES = ['./', 'index.html', 'app.css?v=12', 'icons.js?v=3', 'app.js?v=12', 'icon-180.png', 'manifest.webmanifest', '../anh/logo-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(BAN).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== BAN).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Mạng trước, mất mạng thì dùng bản đã lưu
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(BAN).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
