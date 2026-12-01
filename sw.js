const CACHE = 'autumn-in-peking-v2';
const ASSETS = [
  './', './index.html', './styles.css?v=autumn1', './app.js?v=autumn2', './book.json?v=autumn1', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  ...['anninskaya', 'razlogova'].flatMap(name =>
    Array.from({length: 46}, (_, i) => `./chapters/${name}/${String(i + 1).padStart(2, '0')}.html`))
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE && (key.startsWith('autumn-in-peking-') || key.startsWith('neuromancer-reader-'))).map(key => caches.delete(key)))),
    self.clients.claim()
  ]));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
  } else {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});
