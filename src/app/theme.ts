import { useCallback, useEffect, useState } from 'react';

export type Theme = 'cobalt' | 'black';

export const THEME_STORAGE_KEY = 'fotovolt:theme:v1';

export const THEME_META: Record<Theme, { label: string; shortLabel: string; color: string }> = {
  cobalt: { label: 'Azul Cobalto', shortLabel: 'Cobalto', color: '#164a78' },
  black: { label: 'Negro', shortLabel: 'Negro', color: '#080d15' },
};

export function isTheme(value: unknown): value is Theme {
  return value === 'cobalt' || value === 'black';
}

export function getStoredTheme(): Theme {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(raw) ? raw : 'cobalt';
  } catch {
    return 'cobalt';
  }
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_META[theme].color;
}

export function useTheme(): [Theme, (next: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document !== 'undefined' && isTheme(document.documentElement.dataset.theme)) {
      return document.documentElement.dataset.theme;
    }
    return getStoredTheme();
  });

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignorar si el navegador bloquea el almacenamiento.
    }
  }, []);

  return [theme, setTheme];
}
