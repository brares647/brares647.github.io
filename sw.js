/* Offline copy of the app. The network always comes first, so a new version shows up on the next load as before;
   the saved copy is used only when there is no connection. Progress is not touched: it lives in localStorage. */
const CACHE = 'cfa-practice-v1';
const APP = '/app/';
const FILES = [APP, '/manifest.json', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('cfa-practice-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // the app is one page, whatever follows it in the address (/app/index.html, ?v=2)
  const key = url.pathname === APP || url.pathname === APP + 'index.html' ? APP : url.pathname;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && res.type === 'basic') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}));
    }
    return res;
  }).catch(() => caches.match(key).then(hit => hit || Response.error())));
});
