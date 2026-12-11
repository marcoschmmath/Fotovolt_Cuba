import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppProvider } from './app/AppContext';
import './styles.css';
import './desktop.css';
import './screens/home/home-landing.css';
import './ui/touch.css';
import './ui/solar-views.css';

let mounted = false;

function mount() {
  if (mounted) return;
  mounted = true;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProvider>
        <App />
      </AppProvider>
    </StrictMode>,
  );
}

// Vite enlaza el CSS de producción sin bloquear el HTML inicial. Sólo se
// reemplaza ese HTML cuando la app pueda pintarse con sus propios estilos,
// o tras un error/tiempo límite para no bloquear la aplicación.
const appStyles = document.querySelector<HTMLLinkElement>('link[data-app-css]');
if (!appStyles) {
  mount(); // En desarrollo Vite inyecta los estilos desde los imports.
} else {
  let fallbackTimer: number | undefined;
  const cleanup = () => {
    appStyles.removeEventListener('load', activate);
    appStyles.removeEventListener('error', fallback);
    if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
  };
  const activate = () => {
    if (!appStyles.sheet?.cssRules.length) return;
    cleanup();
    appStyles.media = 'all';
    mount();
  };
  const fallback = () => {
    cleanup();
    // Si llega después del plazo, debe seguir aplicándose al terminar de cargar.
    appStyles.media = 'all';
    mount();
  };
  appStyles.addEventListener('load', activate);
  appStyles.addEventListener('error', fallback);
  fallbackTimer = window.setTimeout(fallback, 4000);
  activate();
}
