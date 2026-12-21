/** Espera a que la app se monte y que la carga inicial deje libre la red. */
export function prepareOfflineFlow() {
  if (import.meta.env.MODE === 'android' || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  let timer: number | undefined;
  const register = () => {
    // Un temporizador también cubre los navegadores sin requestIdleCallback.
    timer = window.setTimeout(() => {
      const scope = new URL('./', document.baseURI);
      void navigator.serviceWorker.register(new URL('sw.js', scope), { scope: scope.pathname }).catch(() => {
        // La app sigue disponible con conexión si falla la precarga.
      });
    }, 0);
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
  return () => {
    window.removeEventListener('load', register);
    window.clearTimeout(timer);
  };
}
