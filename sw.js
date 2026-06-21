/* sw.js — オフライン対応（アプリ一式をキャッシュ）。相対パスで GitHub Pages のサブフォルダでも動く。 */
var CACHE = 'nazotte-maze-v2';
var ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/config.js',
  './js/maze.js',
  './js/audio.js',
  './js/effects.js',
  './js/game.js',
  './js/main.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).then(function (res) {
        // 同一オリジンのものは取得ついでにキャッシュ
        try {
          if (res && res.status === 200 && e.request.url.indexOf(self.location.origin) === 0) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
          }
        } catch (err) {}
        return res;
      }).catch(function () { return caches.match('./index.html'); });
    })
  );
});
