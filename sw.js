/* ختمة اليوم — service worker
   Shell and juz text are precached on install. The 604 page images live in
   their own named cache (khatma-pages-v1) so the app can fill it by itself on
   first open (and «حسابي» can count it, finish it or delete it) without
   touching the shell. The pages cache name stays v1 across shell versions so a
   finished download survives an update. */

const VERSION = 'khatma-v8';
const PAGES = 'khatma-pages-v1';
const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './data/pages.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon-180.png',
];

const isPageImage = (pathname) => /\/assets\/\d{3}-[^/]+\.(webp|png)$/.test(pathname);
/* app code changes far more often than the shell list does; fetching it fresh
   keeps a client from running last week's script out of the cache */
const isAppCode = (pathname) => /\/(app\.js|app\.css)$/.test(pathname);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const list = SHELL.slice();
    try {
      const res = await fetch('./data/pages.json', { cache: 'no-cache' });
      const data = await res.json();
      (data.juzFiles || []).forEach((f) => list.push('./assets/' + f));
    } catch (e) { /* the shell still works without the text */ }
    try { await cache.addAll(list); } catch (e) { /* keep what we can */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k !== VERSION && k !== PAGES).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  /* mushaf pages: their own cache, filled by the download control or on first view */
  if (isPageImage(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGES);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })().catch(() => caches.match(req).then((r) => r || Response.error())));
    return;
  }

  if (isAppCode(url.pathname)) {
    event.respondWith((async () => {
      try {
        /* reload, not the HTTP cache: Pages serves app.js with a 10 minute
           max-age, and a stale copy is exactly what we are trying to avoid */
        const res = await fetch(req, { cache: 'reload' });
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      } catch (e) {
        const hit = await caches.match(req);
        return hit || Response.error();
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
    })
  );
});
