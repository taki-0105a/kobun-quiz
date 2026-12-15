// 公開を終えたので、端末に保存した前の版（アプリと問題データ）を消し、この Service Worker も外す。
// 前の版の sw.js を持つ端末は、次に開いたときにこのファイルを取りに来て、ここで後始末をする。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach(c => c.navigate(c.url));
  })());
});
