/*
 * Service worker sin dependencias. Funciona con Rutas relativas (base './').
 * Objetivo: después de la primera carga, la aplicación abre y calcula sin red.
 */
const VERSION = '__BUILD_VERSION__';
const CACHE_PREFIX = `solar-cuba:${self.registration.scope}:`;
const CACHE = CACHE_PREFIX + VERSION;
const BUILD_ASSETS = ['__BUILD_ASSETS__'];

const CORE = [
  'index.html',
  'manifest.webmanifest',
  'images/solar-home-hero.webp',
  'images/chavez-mark.webp',
  'fonts/space-grotesk.woff2',
  'fonts/instrument-serif-regular.woff2',
  'fonts/instrument-serif-italic.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable.png',
  ...BUILD_ASSETS,
];

function scopeUrl(path) {
  return new URL(path.replace(/^\.\//, ''), self.registration.scope).toString();
}

async function precache() {
  const cache = await caches.open(CACHE);
  // addAll es atómico: no se activa un worker con sólo parte del flujo.
  await cache.addAll(CORE.map((path) => new Request(scopeUrl(path), { cache: path.startsWith('assets/') ? 'default' : 'reload' })));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.resolve().then(() => self.registration.navigationPreload?.enable()).catch(() => {})
      .then(() => caches.keys())
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  const cache = caches.open(CACHE);

  if (request.mode === 'navigate') {
    event.respondWith(
      Promise.resolve(event.preloadResponse).then((response) => response || fetch(request))
        .then(async (response) => response.ok ? response : (await (await cache).match(scopeUrl('index.html'))) || response)
        .catch(async () => (await (await cache).match(scopeUrl('index.html'))) || Response.error()),
    );
    return;
  }

  event.respondWith((async () => {
    const store = await cache;
    const cached = await store.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await store.put(request, response.clone()).catch(() => {});
    return response;
  })());
});
