import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppProvider } from './app/AppContext';
import './styles.css';
import './desktop.css';
import './ui/touch.css';

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProvider>
        <App />
      </AppProvider>
    </StrictMode>,
  );
}

// Vite enlaza el CSS de producción sin bloquear el HTML inicial. Sólo se
// reemplaza ese HTML cuando la app pueda pintarse con sus propios estilos.
const appStyles = document.querySelector<HTMLLinkElement>('link[data-app-css]');
if (!appStyles) {
  mount(); // En desarrollo Vite inyecta los estilos desde los imports.
} else {
  const activate = () => {
    // Algunos navegadores exponen una CSSStyleSheet vacía incluso tras un 404.
    // Los estilos de Vite salen del mismo origen; si falta el CSS, queda el HTML.
    if (!appStyles.sheet?.cssRules.length) return;
    appStyles.removeEventListener('load', activate);
    appStyles.media = 'all';
    mount();
  };
  appStyles.addEventListener('load', activate);
  activate();
}
