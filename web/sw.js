// Mode hors ligne : toute l'appli est gardée sur l'appareil ; les images vues le sont aussi.
// VERSION et FILES sont remplis par tools/build_web.js.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = 'pokedex-app-' + VERSION;
const IMAGES = 'pokedex-images';
const IMG_ROOT = 'https://raw.githubusercontent.com/PokeAPI/sprites/';

// page d'installation (QR code) : jamais gardée, toujours lue en ligne
const isInstall = (u) => /\/telephone\.(html|js)$/.test(new URL(u).pathname);
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(APP)).addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  // seule la page d'installation est ouverte : inutile d'attendre pour remplacer l'ancienne version
  const open = await windows();
  if (open.length && open.every((c) => isInstall(c.url))) await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pokedex-app-') && k !== APP) await caches.delete(k);
  await self.clients.claim();
  // les anciennes versions gardaient la page d'installation : on la recharge depuis Internet
  for (const c of await windows()) {
    const u = new URL(c.url);
    if (isInstall(u) && !u.searchParams.has('v')) { u.searchParams.set('v', VERSION); c.navigate(u.href).catch(() => {}); }
  }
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
  if (url.origin !== location.origin || url.pathname.endsWith('/version.json') || isInstall(url)) return;
  e.respondWith(caches.open(APP).then((c) => c.match(request, { ignoreSearch: true })).then((r) => r || fetch(request)));
});
