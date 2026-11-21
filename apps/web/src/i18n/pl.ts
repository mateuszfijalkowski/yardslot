/**
 * Słownik tekstów UI (tylko język polski). Jedno źródło prawdy dla wszystkich komunikatów –
 * bez biblioteki i18n (wymaganie projektu). Klucze pogrupowane według obszarów aplikacji.
 */
import type { AppointmentStatus, AppointmentType } from '@yardslot/shared';

export const pl = {
  app: {
    name: 'YardSlot',
    tagline: 'Awizacje przewoźników na plac postojowy',
  },
  system: {
    apiStatusLabel: 'Połączenie z API',
    apiChecking: 'Sprawdzanie…',
    apiOk: 'Działa',
    apiDown: 'Brak połączenia',
  },
  appointmentType: {
    DELIVERY: 'Dostawa',
    PICKUP: 'Odbiór',
  } satisfies Record<AppointmentType, string>,
  appointmentStatus: {
    PENDING_VERIFICATION: 'Do weryfikacji',
    CONFIRMED: 'Potwierdzona',
    CHECKED_IN: 'Na placu',
    COMPLETED: 'Zakończona',
    REJECTED: 'Odrzucona',
    CANCELLED: 'Anulowana',
    NO_SHOW: 'Niestawienie',
  } satisfies Record<AppointmentStatus, string>,
} as const;

export type Dictionary = typeof pl;
