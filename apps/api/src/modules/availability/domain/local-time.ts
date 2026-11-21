import { TZDate } from '@date-fns/tz';
import { addDays, format, parseISO } from 'date-fns';

/**
 * Operacje na czasie lokalnym placu. W bazie i w obliczeniach trzymamy momenty (UTC),
 * a „dzień”, „godzina otwarcia” i „dzień tygodnia” zawsze liczymy w strefie placu (`Yard.timezone`).
 */

/** Dzień kalendarzowy (`YYYY-MM-DD`) danego momentu w strefie placu. */
export function localDateOf(instant: Date, timezone: string): string {
  return format(new TZDate(instant, timezone), 'yyyy-MM-dd');
}

/** Dzień tygodnia ISO (1 = poniedziałek … 7 = niedziela) dla daty `YYYY-MM-DD`. */
export function isoWeekday(localDate: string): number {
  const day = parseISO(localDate).getDay();
  return day === 0 ? 7 : day;
}

export function addLocalDays(localDate: string, days: number): string {
  return format(addDays(parseISO(localDate), days), 'yyyy-MM-dd');
}

/** Kolejne dni od `from` do `to` włącznie. */
export function eachLocalDate(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addLocalDays(d, 1)) days.push(d);
  return days;
}

/**
 * Moment odpowiadający godzinie ściennej w strefie placu, np. (2026-03-29, 360) → 06:00 lokalnie.
 * `minuteOfDay = 1440` oznacza północ kończącą dzień (początek następnego).
 */
export function localTimeToInstant(localDate: string, minuteOfDay: number, timezone: string): Date {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  const date = new TZDate(y, m - 1, d, 0, 0, 0, timezone);
  if (minuteOfDay === 1440) return new Date(new TZDate(y, m - 1, d + 1, 0, 0, 0, timezone));
  date.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60);
  return new Date(date);
}

/** Granice doby lokalnej `[00:00, 24:00)` jako momenty (doba ma 23 h lub 25 h przy zmianie czasu). */
export function localDayBounds(localDate: string, timezone: string): { start: Date; end: Date } {
  return {
    start: localTimeToInstant(localDate, 0, timezone),
    end: localTimeToInstant(localDate, 1440, timezone),
  };
}
