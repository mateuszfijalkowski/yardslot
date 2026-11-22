import { mergeSlotsIntoRanges } from './availability-ranges';

const slot = (iso: string) => ({ startAt: iso, endAt: iso, remainingCapacity: 2 });

describe('mergeSlotsIntoRanges', () => {
  it('scala kolejne starty co 15 min w pasma; przerwa (np. blokada) dzieli pasmo', () => {
    const ranges = mergeSlotsIntoRanges(
      [
        slot('2026-12-02T05:00:00.000Z'),
        slot('2026-12-02T05:15:00.000Z'),
        slot('2026-12-02T05:30:00.000Z'),
        // 06:45–08:00 zajęte
        slot('2026-12-02T07:00:00.000Z'),
        slot('2026-12-02T07:15:00.000Z'),
      ],
      15,
    );
    expect(ranges).toEqual([
      {
        firstStart: '2026-12-02T05:00:00.000Z',
        lastStart: '2026-12-02T05:30:00.000Z',
        blockEnd: '2026-12-02T05:45:00.000Z',
        count: 3,
      },
      {
        firstStart: '2026-12-02T07:00:00.000Z',
        lastStart: '2026-12-02T07:15:00.000Z',
        blockEnd: '2026-12-02T07:30:00.000Z',
        count: 2,
      },
    ]);
  });

  it('brak wolnych startów = brak pasm', () => {
    expect(mergeSlotsIntoRanges([], 15)).toEqual([]);
  });
});
