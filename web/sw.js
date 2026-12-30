// Mode hors ligne : toute l'appli est gardée sur l'appareil ; les images vues le sont aussi.
// VERSION et FILES sont remplis par tools/build_web.js.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = 'pokedex-app-' + VERSION;
const IMAGES = 'pokedex-images';
const IMG_ROOT = 'https://raw.githubusercontent.com/PokeAPI/sprites/';

self.addEventListener('install', (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pokedex-app-') && k !== APP) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(IMG_ROOT)) {
    e.respondWith((async () => {
      const c = await caches.open(IMAGES);
      const hit = await c.match(request.url);
      if (hit) return hit;
      const r = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
      if (r.ok) c.put(request.url, r.clone()).catch(() => {});
      return r;
    })());
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== location.origin || url.pathname.endsWith('/version.json')) return;
  e.respondWith(caches.open(APP).then((c) => c.match(request, { ignoreSearch: true })).then((r) => r || fetch(request)));
});
