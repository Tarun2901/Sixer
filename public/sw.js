const CACHE_NAME = 'sixer-v3-static-dev';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './data/sixer.dat',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: 'reload' })))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : Promise.resolve()))
        )
      )
      .then(() => self.clients.claim())
  );
});

function networkFirstWithCache(request, fetchInit, fallbackRequest) {
  return fetch(request, fetchInit)
    .then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() =>
      caches.match(request).then((cached) => {
        if (cached) return cached;
        if (fallbackRequest) {
          return caches.match(fallbackRequest, { ignoreSearch: true }).then((fb) => fb || Response.error());
        }
        return Response.error();
      })
    );
}

function cacheFirstWithNetwork(request) {
  return caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for page navigations so new deployments apply immediately when online
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithCache(request, undefined, './index.html'));
    return;
  }

  // Immutable content-hashed dataset (.dat) -> cache-first for instant repeat & offline loads
  if (/\/data\/sixer\.[0-9a-f]{8,}\.dat$/i.test(url.pathname)) {
    event.respondWith(cacheFirstWithNetwork(request));
    return;
  }

  // Network-first for unhashed dev fallback .dat and manifest.json
  if (url.pathname.endsWith('.dat') || url.pathname.endsWith('/manifest.json')) {
    event.respondWith(networkFirstWithCache(request, { cache: 'no-cache' }));
    return;
  }

  // Cache-first for content-hashed build chunks, fonts, icons, and WebAssembly binaries
  const isCacheableStatic =
    url.pathname.endsWith('.wasm') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.json');

  if (!isCacheableStatic) return;

  event.respondWith(cacheFirstWithNetwork(request));
});
