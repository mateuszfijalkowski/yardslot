import { createContext, useContext } from 'react';

/**
 * Motyw jasny / ciemny. `system` = zgodnie z ustawieniem systemu (prefers-color-scheme),
 * `light` / `dark` = wybór użytkownika zapamiętany w przeglądarce (atrybut `data-theme` na <html>).
 * Ten sam klucz czyta skrypt w index.html przed pierwszym renderem (bez „mignięcia” motywu).
 */
export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'ys-theme';

export function readStoredTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system'; // np. tryb prywatny z zablokowanym localStorage
  }
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'system') delete root.dataset['theme'];
  else root.dataset['theme'] = mode;
  try {
    if (mode === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // brak zapisu nie blokuje zmiany motywu w bieżącej sesji
  }
}

export interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme wymaga <ThemeProvider>');
  return ctx;
}
