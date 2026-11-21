import { createContext } from 'react';

/**
 * Zestaw ikon aktywny w aplikacji. Na czas wyboru (E2a) oba zestawy są dostępne i przełączane
 * na stronie /dev/ui; po decyzji zostanie jeden (ADR 0011).
 */
export type IconSet = 'lucide' | 'sygnal';

export const ICON_SET_STORAGE_KEY = 'ys-icon-set';

export function readStoredIconSet(): IconSet {
  try {
    return localStorage.getItem(ICON_SET_STORAGE_KEY) === 'sygnal' ? 'sygnal' : 'lucide';
  } catch {
    return 'lucide';
  }
}

export function storeIconSet(set: IconSet): void {
  try {
    localStorage.setItem(ICON_SET_STORAGE_KEY, set);
  } catch {
    // tylko wygoda – bez zapisu wybór działa do odświeżenia strony
  }
}

export const IconSetContext = createContext<IconSet>('lucide');
