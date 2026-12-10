/* Aurelia Code — Service Worker
 * Deterministic offline shell + controlled updates.
 *
 * Strategy:
 *  - install:  atomically precache the FULL app shell (all files below) before
 *              activation. No skipWaiting() here — updates are user-controlled
 *              so a running session is never swapped mid-flight.
 *  - activate: prune every cache from older releases, claim clients.
 *  - message:  { type: 'SKIP_WAITING' } from the page activates a waiting
 *              update immediately (wired to the "Reload" toast action).
 *  - fetch:    same-origin GET only.
 *              · navigations  -> cache-first with silent background refresh
 *              · shell assets -> cache-first (precached; filled on miss)
 *              · dynamic URLs (query strings, e.g. cache-busted plugin
 *                imports) -> network passthrough, never cached (no bloat).
 *              Cross-origin and non-GET requests always go to the network.
 */

const CACHE_NAME = 'aurelia-editor-v14';

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './icons/favicon.svg',
  './icons/favicon.ico',
  './icons/apple-touch-icon.png',
  './icons/icon-16.png',
  './icons/icon-32.png',
  './icons/icon-48.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-384.png',
  './icons/maskable-512.png',
  './icons/shortcut-new-file.png',
  './icons/shortcut-open-folder.png',
  './icons/shortcut-palette.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_SHELL.map((path) =>
        new Request(new URL(path, self.registration.scope), { cache: 'reload' })
      ))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return; // blob:, data:, ...

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cached = (await caches.match('./index.html')) || (await caches.match('./'));
        if (cached) {
          // Serve instantly, refresh the shell copy in the background.
          event.waitUntil(
            fetch(request)
              .then((res) => (res && res.ok ? caches.open(CACHE_NAME).then((c) => c.put('./index.html', res)) : null))
              .catch(() => {})
          );
          return cached;
        }
        try {
          const res = await fetch(request);
          if (res && res.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put('./index.html', res.clone());
          }
          return res;
        } catch {
          return new Response('Aurelia Code is offline and the app shell is not cached yet.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' }
          });
        }
      })()
    );
    return;
  }

  // Explicitly uncached requests (e.g. plugin discovery with cache:'no-store')
  // always bypass the cache and go to the network.
  if (request.cache === 'no-store' || request.cache === 'no-cache') return;

  // Cache-busted / dynamic URLs (e.g. plugin imports with ?v=...) — passthrough.
  if (url.search) return;

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const res = await fetch(request);
        if (res && res.ok && res.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, res.clone());
        }
        return res;
      } catch {
        return new Response('Offline and not cached', { status: 503, statusText: 'Service Unavailable' });
      }
    })()
  );
});