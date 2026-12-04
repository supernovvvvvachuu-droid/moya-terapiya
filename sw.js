const cacheName = 'my-therapy:'+self.registration.scope+':v5';
const shell = ['./','index.html','style.css','app.js','core.js','storage.js','views.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  const files = shell.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'}));
  await cache.addAll(files);
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('my-therapy:'+self.registration.scope+':') && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window'});
    const app = windows.find(client => client.url.startsWith(self.registration.scope));
    if (app) await app.focus();
    else await self.clients.openWindow(self.registration.scope);
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.mode === 'navigate') return (await cache.match('index.html')) || fetch(request);
    return (await cache.match(request)) || fetch(request);
  })());
});