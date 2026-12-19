/*
 * Retira el service worker antiguo que tenía alcance sobre todo el dominio.
 * La aplicación nueva registra su propio worker aislado en /app/.
 */
const PREFIX = \`solar-cuba:\${self.registration.scope}:\`;
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX)).map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true })),
  );
});
