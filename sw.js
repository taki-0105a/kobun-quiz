// 一度開けば、通信のない場所でも解けるようにする。
// 画面の部品は先に保存したものを使い、問題データは通信できれば最新を取りに行く。
const VERSION = 'kobun-quiz-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const DATA = new URL('questions.json', self.location).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll([...SHELL, DATA])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url.split('?')[0];
  if (url === DATA) {
    // 問題データ：通信優先（直した問題がすぐ届く）。通信できなければ保存したもの
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(DATA, copy)); }
      return res;
    }).catch(() => caches.match(DATA)));
    return;
  }
  // 画面の部品：保存したものを優先
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req)));
});
