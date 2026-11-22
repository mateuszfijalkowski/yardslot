import { createContext, useContext } from 'react';
import type { Tone } from '../../domain/status-ui';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: Exclude<Tone, 'neutral' | 'inactive'>;
  /** Czas wyświetlania w ms; domyślnie 5 s (błędy 8 s). */
  duration?: number;
}

export interface ToastApi {
  show: (options: ToastOptions) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast wymaga <ToastProvider>');
  return ctx;
}

/**
 * Rejestracja „gniazda” na powiadomienia w otwartym oknie modalnym. Natywny `<dialog>` z
 * `showModal()` leży w warstwie top layer i zasłania (oraz wyłącza z dostępności) resztę strony –
 * powiadomienie poza oknem byłoby niewidoczne. Zwraca funkcję wyrejestrowania.
 */
export type RegisterToastOutlet = (node: HTMLElement) => () => void;

export const ToastOutletContext = createContext<RegisterToastOutlet | null>(null);
