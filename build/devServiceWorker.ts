import type { Plugin } from 'vite';

// Un perfil que usó preview en este origen puede seguir controlado por la PWA.
// Entrega un worker de retirada en la misma URL, sin tocar los datos locales.
const retireWorker = `
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));
`;

export function devServiceWorker(): Plugin {
  return {
    name: 'retire-production-worker-in-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || req.url?.split('?')[0] !== `${server.config.base}sw.js`) return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(retireWorker);
      });
    },
  };
}
