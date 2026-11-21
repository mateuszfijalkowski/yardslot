import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import { pl } from 'date-fns/locale';

/** Polska odmiana liczebnika: 1 auto, 2–4 auta, 5+ aut (12–14 aut). */
export function plural(n: number, forms: readonly [string, string, string]): string {
  if (n === 1) return forms[0];
  const lastTwo = n % 100;
  const last = n % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? forms[1] : forms[2];
}

/** Data i godzina w strefie placu, np. „środa, 2 grudnia 2026, 06:30”. */
export function formatLocal(
  date: Date,
  timezone: string,
  pattern = 'EEEE, d MMMM yyyy, HH:mm',
): string {
  return format(new TZDate(date, timezone), pattern, { locale: pl });
}
