// Service worker Libro dei Canti: precache completo, offline vero.
const APP_VERSION = '1.25.0';
const CACHE_NAME = `libro-canti-${APP_VERSION}`;
const ASSETS = ['./', './index.html', './css/style.css', './js/app.js',
  './js/chords.js', './js/backup.js', './js/sync.js', './js/drive.js', './js/songs.js', './js/extra.js', './js/liturgia.js', './js/diagrammi.js', './manifest.json', './icons/icon.svg'];
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Precache essenziale completo o niente attivazione: la cache
    // precedente resta valida finché la nuova non è intera.
    await Promise.all(ASSETS.map(async (asset) => {
      const response = await fetch(`${asset}?v=${APP_VERSION}`, { cache: 'reload' });
      if (!response.ok) throw new Error(`precache ${asset}: ${response.status}`);
      await cache.put(asset, response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Solo le nostre cache vecchie: sullo stesso dominio vive anche
    // Tavolo Arcano, la sua cache offline non va toccata.
    await Promise.all(names.filter((n) => n.startsWith('libro-canti-') && n !== CACHE_NAME).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // Drive e Google non passano mai dalla cache: servono dati freschi.
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request).then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    const response = await network;
    if (response) return response;
    if (request.mode === 'navigate') return cache.match('./index.html');
    return new Response('Offline', { status: 503 });
  })());
});
