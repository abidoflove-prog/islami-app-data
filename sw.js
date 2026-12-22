const CACHE_NAME = 'noor-e-islam-v100';
const PROTECTED_CACHES = [
  CACHE_NAME,
  'noor-offline-data-v1',
  'noor-offline-audio-v1',
  'noor-offline-books-v1'
];

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './assets/hero-madinah.jpg',
  './assets/azan.mp3',
  './assets/fonts/DigitalKhattIndoPak.otf',
  './css/style.css?v=95',
  './js/config.js?v=95',
  './js/dataService.js?v=95',
  './js/islamicExtras.js?v=95',
  './js/namesData.js?v=95',
  './js/app.js?v=95',
  './extra/hadith.js?v=95'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => !PROTECTED_CACHES.includes(k))
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Instant Cache-First (Stale-While-Revalidate) for GET app shell & fonts ONLY — NEVER intercept PUT/POST or GitHub API!
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }
  const url = event.request.url;
  if (url.includes('api.github.com') || url.includes('raw.githubusercontent.com') || url.includes('admin.html') || url.includes('admin.js') || url.includes('admin.css')) {
    return;
  }

  // Serve saved offline MP3s directly to <audio> elements (do NOT double-proxy JS download fetches)
  if (event.request.destination === 'audio') {
    event.respondWith(
      caches.open('noor-offline-audio-v1').then((audioCache) =>
        audioCache.match(url).then((cachedAudio) => cachedAudio || fetch(event.request))
      )
    );
    return;
  }

  // Never intercept cross-origin MP3 download fetches from dataService.js
  if (url.toLowerCase().includes('.mp3') && !url.startsWith(self.location.origin)) {
    return;
  }

  const isHtmlNav =
    event.request.mode === 'navigate' ||
    url.endsWith('/') ||
    url.endsWith('/index.html') ||
    url.includes('/index.html?');

  // Network-First for index.html so updates appear immediately on refresh (falls back to cache offline)
  if (isHtmlNav) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(event.request).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
