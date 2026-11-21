import { TZDate } from '@date-fns/tz';
import { addDays, format, parseISO } from 'date-fns';
import { pl as plLocale } from 'date-fns/locale';

/**
 * Czas na froncie – zawsze w strefie placu (`Yard.timezone`), niezależnie od strefy przeglądarki.
 * Serwer przyjmuje i zwraca momenty ISO 8601 (UTC lub z przesunięciem).
 */
export const DEFAULT_TIMEZONE = 'Europe/Warsaw';

const inZone = (iso: string | Date, tz: string) => new TZDate(new Date(iso), tz);

/** Dzień placu `YYYY-MM-DD` dla momentu. */
export function localDate(iso: string | Date, tz = DEFAULT_TIMEZONE): string {
  return format(inZone(iso, tz), 'yyyy-MM-dd');
}

/** Dzisiejszy dzień w strefie placu. */
export function todayLocal(tz = DEFAULT_TIMEZONE): string {
  return localDate(new Date(), tz);
}

export function addLocalDays(date: string, days: number): string {
  return format(addDays(parseISO(date), days), 'yyyy-MM-dd');
}

/** Godzina `HH:mm` w strefie placu. */
export function formatTime(iso: string | Date, tz = DEFAULT_TIMEZONE): string {
  return format(inZone(iso, tz), 'HH:mm');
}

/** Np. „pon., 2 gru 2026”. */
export function formatDateShort(isoOrDate: string | Date, tz = DEFAULT_TIMEZONE): string {
  const d =
    typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
      ? parseISO(isoOrDate)
      : inZone(isoOrDate, tz);
  return format(d, 'EEE, d MMM yyyy', { locale: plLocale });
}

/** Np. „poniedziałek, 2 grudnia 2026”. */
export function formatDateLong(isoOrDate: string | Date, tz = DEFAULT_TIMEZONE): string {
  const d =
    typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
      ? parseISO(isoOrDate)
      : inZone(isoOrDate, tz);
  return format(d, 'EEEE, d MMMM yyyy', { locale: plLocale });
}

/** Np. „pon., 2 gru 2026, 08:30–09:15”. */
export function formatRange(startIso: string, endIso: string, tz = DEFAULT_TIMEZONE): string {
  return `${formatDateShort(startIso, tz)}, ${formatTime(startIso, tz)}–${formatTime(endIso, tz)}`;
}

/** Np. „21.11.2026, 14:05” – znaczniki w historii. */
export function formatDateTime(iso: string, tz = DEFAULT_TIMEZONE): string {
  return format(inZone(iso, tz), 'dd.MM.yyyy, HH:mm');
}

/** Dzień + godzina ścienna w strefie placu → moment ISO z przesunięciem (do API). */
export function localDateTimeToIso(date: string, time: string, tz = DEFAULT_TIMEZONE): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  return new TZDate(y, m - 1, d, hh, mm, 0, tz).toISOString();
}
