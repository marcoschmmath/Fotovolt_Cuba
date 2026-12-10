import { Component, Suspense, type ReactNode } from 'react';

class LoadBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function ScreenBoundary({ children, inline }: { children: ReactNode; inline?: ReactNode }) {
  return (
    <LoadBoundary fallback={inline ?? (
      <section className="block stack" role="alert">
        <p>No se pudo abrir esta pantalla. Si todavía no se había descargado, recupera la conexión y vuelve a intentarlo.</p>
        <button type="button" className="linkish" onClick={() => window.location.reload()}>Recargar página</button>
      </section>
    )}>
      <Suspense fallback={inline ?? <p className="block" role="status">Cargando pantalla…</p>}>
        {children}
      </Suspense>
    </LoadBoundary>
  );
}
