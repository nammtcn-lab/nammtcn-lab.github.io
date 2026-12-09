// Tự động sinh khi build
const CACHE = 'vht-mxfxc7zo';
const ASSETS = ["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./assets/bia-sach-DwHrrOvq.jpg","./assets/qr-ca-phe-CEwEgGZ7.jpg","./assets/nam-chan-dung-uhv4FZw9.png","./assets/vn-sans-DJfwRWrj.ttf","./assets/index-lDNpvUnl.css","./assets/index-BAsmCVTi.js","./assets/pdf-Bk2WR5zM.js","./assets/pdf.worker-YXtj75XS.js","./assets/qrcode-C2_U8-rg.js","./assets/jspdf.es.min-DWNbr9CF.js","./assets/html2canvas.esm-CBrSDip1.js","./assets/purify.es-BwoZCkIS.js","./assets/index.es-Wqg_Shds.js","./assets/_commonjsHelpers-C4iS2aBk.js"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
