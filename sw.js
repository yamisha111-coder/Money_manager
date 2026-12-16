// Офлайн-кэш приложения. При выпуске новой версии меняется VERSION.
const VERSION = 'v2.8';
const CACHE = 'finance-' + VERSION;
const FILES = [
  './', './index.html', './app.js', './icons.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png',
  './fonts/onest-cyrillic-400-normal.woff2', './fonts/onest-latin-400-normal.woff2', './fonts/onest-latin-ext-400-normal.woff2',
  './fonts/onest-cyrillic-500-normal.woff2', './fonts/onest-latin-500-normal.woff2', './fonts/onest-latin-ext-500-normal.woff2',
  './fonts/onest-cyrillic-600-normal.woff2', './fonts/onest-latin-600-normal.woff2', './fonts/onest-latin-ext-600-normal.woff2',
  './fonts/unbounded-cyrillic-500-normal.woff2', './fonts/unbounded-latin-500-normal.woff2', './fonts/unbounded-latin-ext-500-normal.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('finance-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).catch(() =>
      req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
