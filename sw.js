/* The app opens from the copy saved in the browser, at once and also offline. Each time it opens, this looks for a newer
   version; a new one is saved whole (page, lessons, Level II-III questions) and shown at the next opening, or right away
   if the reader takes the offer. Progress is not touched: it lives in localStorage. */
const CACHE = 'cfa-practice-v2';
const APP = '/app/';
const EXTRAS = ['/manifest.json', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png'];
const FONTS = 'https://fonts.gstatic.com';
/* the side files the page names, with their version: "lessons.js?v=1a2b3c4d" */
const parts = html => [...new Set(html.match(/\b(?:lessons|levels-2-3)\.js\?v=\w+/g) || [])].map(f => APP + f);
const isPart = url => url.pathname === APP + 'lessons.js' || url.pathname === APP + 'levels-2-3.js';

/* save a page and the files it names; the page goes last, so the saved page never points at a missing file */
async function keep(cache, res) {
  const html = await res.clone().text(), files = parts(html);
  if (files.length < 2) return false; // not the app (an error page, a login page of some network)
  await Promise.all(files.map(async f => {
    if (await cache.match(f)) return;
    const r = await fetch(f);
    if (!r.ok) throw new Error(f + ' ' + r.status);
    await cache.put(f, r);
  }));
  const before = await cache.match(APP), old = before ? parts(await before.text()) : [];
  await cache.put(APP, res);
  // files of the version just replaced stay one more round: a tab may still be using it
  for (const k of await cache.keys()) { const u = new URL(k.url); if (isPart(u) && !files.concat(old).includes(u.pathname + u.search)) await cache.delete(k); }
  return true;
}
let looking = null;
function update() {
  return looking || (looking = (async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(APP);
    const res = await fetch(APP, { cache: 'no-cache' });
    if (!res.ok || res.redirected) return;
    if (saved) {
      const tag = res.headers.get('etag');
      if (tag && tag === saved.headers.get('etag')) return;
      if (await res.clone().text() === await saved.clone().text()) return;
    }
    if (await keep(cache, res) && saved) (await self.clients.matchAll({ type: 'window' })).forEach(c => { if (new URL(c.url).pathname.startsWith(APP)) c.postMessage({ type: 'new-version' }); });
  })().catch(() => {}).finally(() => { looking = null; }));
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), res = await fetch(APP, { cache: 'no-cache' });
    if (!res.ok || !await keep(cache, res)) throw new Error('app not available');
    await cache.addAll(EXTRAS);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('cfa-practice-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  // font files never change under one address
  if (url.origin === FONTS) { e.respondWith(savedFirst(e, req)); return; }
  if (url.origin !== location.origin) return;
  if (url.pathname === APP || url.pathname === APP + 'index.html') {
    e.respondWith(caches.match(APP, { cacheName: CACHE }).then(hit => { if (hit) { e.waitUntil(update()); return hit; } return fetch(req); }));
  } else if (isPart(url) && url.search) e.respondWith(savedFirst(e, req));
  else e.respondWith(fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(url.pathname, copy)).catch(() => {})); }
    return res;
  }).catch(() => caches.match(url.pathname, { cacheName: CACHE }).then(hit => hit || Response.error())));
});
function savedFirst(e, req) {
  return caches.match(req, { cacheName: CACHE }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})); }
    return res;
  }));
}
