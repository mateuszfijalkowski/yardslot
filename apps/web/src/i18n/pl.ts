import type { AppointmentStatus, AppointmentType, OccupancyLevel } from '@yardslot/shared';

/**
 * Polska odmiana liczebnika: 1 auto, 2–4 auta, 5+ aut (ale 22 auta, 12 aut).
 * Formy: [pojedyncza, mnoga 2–4, mnoga dopełniacz].
 */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(n);
  if (abs === 1) return forms[0];
  const lastTwo = abs % 100;
  const last = abs % 10;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return forms[1];
  return forms[2];
}

/**
 * Słownik tekstów UI (tylko język polski). Jedno źródło prawdy dla wszystkich komunikatów –
 * bez biblioteki i18n (wymaganie projektu). Klucze pogrupowane według obszarów aplikacji.
 */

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
  occupancy: {
    free: 'Wolne',
    limited: 'Ograniczone',
    full: 'Pełne',
    closed: 'Zamknięte',
  } satisfies Record<OccupancyLevel, string>,
  occupancyHint: {
    free: 'Dużo wolnych terminów',
    limited: 'Ponad 70% pojemności zajęte',
    full: 'Brak wolnych terminów dla tej liczby aut',
    closed: 'Plac nieczynny lub poza zakresem rezerwacji',
  } satisfies Record<OccupancyLevel, string>,
  format: {
    vehicles: (n: number) => `${n} ${plural(n, ['auto', 'auta', 'aut'])}`,
  },
  calendarView: {
    day: 'Dzień',
    week: 'Tydzień',
    month: 'Miesiąc',
    list: 'Lista',
    today: 'Dziś',
    previous: 'Poprzedni okres',
    next: 'Następny okres',
  },
  theme: {
    label: 'Motyw',
    system: 'Systemowy',
    light: 'Jasny',
    dark: 'Ciemny',
  },
  ui: {
    close: 'Zamknij',
    loading: 'Ładowanie…',
    required: 'wymagane',
    optional: 'opcjonalne',
    noResults: 'Brak wyników',
    sortAscending: 'sortowanie rosnąco',
    sortDescending: 'sortowanie malejąco',
    sortBy: (column: string) => `Sortuj według: ${column}`,
    pagination: 'Stronicowanie',
    previousPage: 'Poprzednia strona',
    nextPage: 'Następna strona',
    pageOf: (page: number, pages: number) => `Strona ${page} z ${pages}`,
    totalResults: (total: number) => `Wyników: ${total}`,
    notifications: 'Powiadomienia',
    dismiss: 'Zamknij powiadomienie',
  },
  /** Strona podglądu design systemu (/dev/ui) – materiał do akceptacji i screenów. */
  devUi: {
    title: 'Design system',
    subtitle: 'Kierunek „Sygnał” – podgląd komponentów w obu motywach',
    iconSet: 'Zestaw ikon',
    iconSetLucide: 'A: lucide',
    iconSetSygnal: 'B: własny „Sygnał”',
    toc: 'Spis sekcji',
    sections: {
      colors: 'Kolory',
      typography: 'Typografia',
      icons: 'Ikony – porównanie zestawów',
      buttons: 'Przyciski',
      forms: 'Formularze',
      statuses: 'Statusy i zajętość',
      feedback: 'Komunikaty i powiadomienia',
      table: 'Tabela',
      dialogs: 'Okna i szuflady',
      states: 'Ładowanie i stany puste',
      calendar: 'Kalendarz (FullCalendar 7, MIT)',
      gate: 'Przykład: karta przy bramie',
    },
    contrastNote:
      'Każda para kolorów spełnia WCAG 2.2 AA (tekst ≥ 4,5:1, elementy ≥ 3:1) – sprawdza to CI.',
    iconsNote:
      'A – lucide-react (ISC): zaokrąglone zakończenia, styl uniwersalny. B – własny zestaw: kwadratowe zakończenia i ostre narożniki, komunikaty w kształtach znaków drogowych. Przełącznik u góry zmienia ikony na całej stronie.',
  },
} as const;

export type Dictionary = typeof pl;
