import type { Slot } from '@yardslot/shared';

/** Pasmo wolnego czasu: kolejne możliwe starty co `granularity` min, scalone w jeden blok. */
export interface FreeRange {
  /** Pierwszy możliwy start (ISO). */
  firstStart: string;
  /** Ostatni możliwy start (ISO). */
  lastStart: string;
  /** Koniec bloku w kalendarzu = ostatni start + siatka (ISO). */
  blockEnd: string;
  count: number;
}

/**
 * Scala wolne starty w pasma (06:00, 06:15, 06:30 → jedno pasmo 06:00–06:30), żeby w widoku
 * dnia i tygodnia pokazać kilka czytelnych bloków zamiast dziesiątek małych zdarzeń.
 */
export function mergeSlotsIntoRanges(
  slots: readonly Slot[],
  granularityMinutes: number,
): FreeRange[] {
  const step = granularityMinutes * 60_000;
  const ranges: FreeRange[] = [];
  for (const slot of slots) {
    const start = Date.parse(slot.startAt);
    const last = ranges.at(-1);
    if (last && Date.parse(last.lastStart) + step === start) {
      last.lastStart = slot.startAt;
      last.blockEnd = new Date(start + step).toISOString();
      last.count += 1;
    } else {
      ranges.push({
        firstStart: slot.startAt,
        lastStart: slot.startAt,
        blockEnd: new Date(start + step).toISOString(),
        count: 1,
      });
    }
  }
  return ranges;
}
