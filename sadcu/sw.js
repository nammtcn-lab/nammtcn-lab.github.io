// Lưu sẵn app để mở nhanh và vẽ được khi mất mạng.
// Nam 14/12/2026: file của sadcu luôn hỏi mạng trước (có mạng là bản mới nhất, mất mạng mới lấy bản lưu sẵn).
// Trước lấy bản lưu trước nên app.js mới chạy chung ky-hieu.js cũ: nút Số trên máy tính bấm không ăn.
const CACHE = 'sadcu-v290';
const FILES = ['./', 'index.html', 'sadcu.css?v=290', 'js/app.js?v=290', 'js/hinh.js', 'js/dien-tich.js', 'js/thu-vien.js', 'js/ky-hieu.js', 'js/thu-vien-cad.js', 'js/thu-vien-tbt.js', 'js/khoi.js', 'js/thang.js', 'js/hatch.js', 'js/hatch-pat.js', 'js/tbt-ve.js', 'js/tbt-dong.js', 'js/polygon-clipping.min.js', 'js/dxf.js', 'js/doc-dwg.js', 'js/bang-ma.js', 'js/qrcode.mjs', 'manifest.webmanifest', 'anh/icon-192.png', 'anh/logo.svg', 'anh/logo-trong.svg', 'anh/favicon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith('sadcu')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Android: Zalo, Gmail… bấm Chia sẻ → sadcu. Giữ file trong cache riêng (không bị xoá khi đổi bản) rồi mở app ở ?chia-se
  if (e.request.method === 'POST' && url.origin === location.origin && url.searchParams.has('chia-se')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData(), f = fd.getAll('file').find((x) => x && x.size);
        if (f) { const c = await caches.open('share-sadcu'); await c.put('file', new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'ban-ve') } })); }
      } catch { /* mở app, app báo không nhận được file */ }
      return Response.redirect(new URL('./?chia-se', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  if (url.pathname.includes('/sadcu/')) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then((hit) => hit || Response.error())));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    // bộ đọc DWG dùng chung với coicad (coicad/lib): tải lần đầu mở DWG rồi giữ lại, mất mạng vẫn mở được
    if (r.ok && (url.pathname.includes('/sadcu/') || url.pathname.includes('/coicad/lib/'))) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  })));
});
