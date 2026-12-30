/* Aurelia Code — Service Worker (v84) */

const CACHE_NAME = 'aurelia-editor-v84';

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './sw.js',
  './manifest.json',
  './plugins.json',
  './plugins/ai-hub-bus.js',
  './plugins/plugin-maker.js',
  './plugins/welcome-cycle.js',
  './plugins/upgrade-cycle-studio.js',
  './favicon.svg'
];

const cacheResponse = async (request, response) => {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  } catch (error) {
    console.warn('[Aurelia SW] Cache update failed:', error);
  }
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        await Promise.all(APP_SHELL.map(async (path) => {
          const url = new URL(path, self.registration.scope);
          url.searchParams.set('__aurelia_shell', CACHE_NAME);
          const response = await fetch(new Request(url, { cache: 'reload' }));
          if (!response.ok) throw new Error(`Failed to cache app shell asset: ${path}`);
          await cache.put(new Request(new URL(path, self.registration.scope)), response);
        }));
      } catch (error) {
        await caches.delete(CACHE_NAME);
        throw error;
      }
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('aurelia-editor-') && k !== CACHE_NAME).map((k) => caches.delete(k)));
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
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cached = (await caches.match('./index.html')) || (await caches.match('./'));
        if (cached) {
          event.waitUntil(
            fetch(request)
              .then(async (res) => {
                if (res && res.ok) await cacheResponse(new URL('./index.html', self.registration.scope), res);
              })
              .catch(() => {})
          );
          return cached;
        }
        try {
          const res = await fetch(request);
          if (res && res.ok) await cacheResponse(new URL('./index.html', self.registration.scope), res);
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

  if (request.cache === 'no-store' || request.cache === 'no-cache' || request.cache === 'reload') return;
  if (url.search) return;

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const res = await fetch(request);
        if (res && res.ok && res.type === 'basic') await cacheResponse(request, res);
        return res;
      } catch {
        return new Response('Offline and not cached', { status: 503, statusText: 'Service Unavailable' });
      }
    })()
  );
});