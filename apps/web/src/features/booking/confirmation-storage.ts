import type { CreateAppointmentResponse } from '@yardslot/shared';

/**
 * Dane potwierdzenia trzymane w sessionStorage tej karty – odświeżenie strony potwierdzenia
 * ich nie gubi, a po zamknięciu karty znikają (token zarządzania nie zostaje w przeglądarce).
 */
export interface StoredConfirmation extends CreateAppointmentResponse {
  companyName: string;
  contactEmail: string;
}

const KEY = 'ys-last-booking';

export function saveConfirmation(data: StoredConfirmation): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // brak zapisu – potwierdzenie i tak pokaże się po przejściu (stan w pamięci przez mutację)
  }
}

export function readConfirmation(): StoredConfirmation | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredConfirmation) : null;
  } catch {
    return null;
  }
}
