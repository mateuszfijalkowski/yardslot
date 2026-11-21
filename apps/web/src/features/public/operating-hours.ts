import type { OperatingHoursDay } from '@yardslot/shared';

export interface HoursGroup {
  /** Pierwszy i ostatni dzień tygodnia grupy (ISO: 1 = pn … 7 = nd). */
  fromDay: number;
  toDay: number;
  /** `null` = nieczynne. */
  hours: { opensAt: string; closesAt: string } | null;
}

const key = (d: OperatingHoursDay) => (d.isClosed ? 'closed' : `${d.opensAt}-${d.closesAt}`);

/**
 * Łączy kolejne dni o tych samych godzinach (pn–pt 06:00–22:00, sb 07:00–15:00, nd nieczynne),
 * żeby godziny pracy zajmowały 2–3 wiersze zamiast siedmiu.
 */
export function groupOperatingHours(days: readonly OperatingHoursDay[]): HoursGroup[] {
  const sorted = [...days].sort((a, b) => a.weekday - b.weekday);
  const groups: (HoursGroup & { key: string })[] = [];
  for (const day of sorted) {
    const last = groups.at(-1);
    const k = key(day);
    if (last && last.key === k && last.toDay + 1 === day.weekday) {
      last.toDay = day.weekday;
    } else {
      groups.push({
        key: k,
        fromDay: day.weekday,
        toDay: day.weekday,
        hours: day.isClosed ? null : { opensAt: day.opensAt!, closesAt: day.closesAt! },
      });
    }
  }
  return groups.map(({ key: _key, ...group }) => group);
}
