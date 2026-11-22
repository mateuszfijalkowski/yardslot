import { groupOperatingHours } from './operating-hours';

const open = (weekday: number, opensAt: string, closesAt: string) => ({
  weekday,
  isClosed: false,
  opensAt,
  closesAt,
});
const closed = (weekday: number) => ({ weekday, isClosed: true, opensAt: null, closesAt: null });

describe('groupOperatingHours', () => {
  it('łączy kolejne dni o tych samych godzinach', () => {
    const week = [
      closed(7),
      open(1, '06:00', '22:00'),
      open(2, '06:00', '22:00'),
      open(3, '06:00', '22:00'),
      open(4, '06:00', '22:00'),
      open(5, '06:00', '22:00'),
      open(6, '07:00', '15:00'),
    ];
    expect(groupOperatingHours(week)).toEqual([
      { fromDay: 1, toDay: 5, hours: { opensAt: '06:00', closesAt: '22:00' } },
      { fromDay: 6, toDay: 6, hours: { opensAt: '07:00', closesAt: '15:00' } },
      { fromDay: 7, toDay: 7, hours: null },
    ]);
  });

  it('nie łączy dni rozdzielonych innymi godzinami', () => {
    const groups = groupOperatingHours([
      open(1, '06:00', '22:00'),
      open(2, '08:00', '16:00'),
      open(3, '06:00', '22:00'),
    ]);
    expect(groups.map((g) => [g.fromDay, g.toDay])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });
});
