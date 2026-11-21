import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import {
  type AvailabilityContext,
  candidateStarts,
  dayOccupancy,
  daySlots,
  type EngineOperatingDay,
  type EngineRules,
  evaluateStart,
  handlingMinutes,
  type Interval,
  mergeIntervals,
  operatingWindow,
  peakConcurrency,
  suggestSlots,
} from './availability-engine.js';
import { localDayBounds, localTimeToInstant } from './local-time.js';

const TZ = 'Europe/Warsaw';

const rules: EngineRules = {
  timezone: TZ,
  maxConcurrentTrucks: 2,
  baseHandlingMinutes: 20,
  minutesPerVehicle: 10,
  slotGranularityMinutes: 15,
  maxVehiclesPerAppointment: 10,
  bookingHorizonDays: 21,
  minLeadTimeHours: 2,
};

/** Pn–Pt 06:00–22:00, So 06:00–14:00, Nd zamknięte. */
const weekHours: EngineOperatingDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
  if (weekday === 7) return { weekday, isClosed: true, opensAtMinute: null, closesAtMinute: null };
  return {
    weekday,
    isClosed: false,
    opensAtMinute: 360,
    closesAtMinute: weekday === 6 ? 840 : 1320,
  };
});

/** Wtorek 1.12.2026, 08:00 czasu lokalnego (CET, UTC+1). */
const NOW = new Date('2026-12-01T07:00:00Z');

/** Moment z godziny lokalnej, np. at('2026-12-02', '10:15'). */
function at(date: string, time: string): Date {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return localTimeToInstant(date, h * 60 + m, TZ);
}

function appt(date: string, from: string, to: string): Interval {
  return { start: at(date, from), end: at(date, to) };
}

function ctx(overrides: Partial<AvailabilityContext> = {}): AvailabilityContext {
  return {
    rules,
    operatingHours: weekHours,
    closures: [],
    appointments: [],
    now: NOW,
    ...overrides,
  };
}

function localLabel(d: Date): string {
  return format(new TZDate(d, TZ), 'HH:mm');
}

describe('handlingMinutes', () => {
  it('liczy base + auta × perVehicle i zaokrągla w górę do siatki', () => {
    expect(handlingMinutes(rules, 1)).toBe(30); // 20 + 10 = 30
    expect(handlingMinutes(rules, 2)).toBe(45); // 40 → 45
    expect(handlingMinutes(rules, 10)).toBe(120); // 120
  });

  it('bez perVehicle przyjmuje stały czas, minimum jedna jednostka siatki', () => {
    expect(handlingMinutes({ ...rules, minutesPerVehicle: null }, 7)).toBe(30);
    expect(handlingMinutes({ ...rules, minutesPerVehicle: null, baseHandlingMinutes: 0 }, 1)).toBe(
      15,
    );
  });
});

describe('operatingWindow i candidateStarts', () => {
  it('zamienia godziny lokalne na momenty UTC i zwraca null dla dnia zamkniętego', () => {
    expect(operatingWindow('2026-12-01', ctx())).toEqual({
      start: new Date('2026-12-01T05:00:00Z'),
      end: new Date('2026-12-01T21:00:00Z'),
    });
    expect(operatingWindow('2026-12-06', ctx())).toBeNull(); // niedziela
  });

  it('generuje starty co 15 min tak, by cała obsługa mieściła się w oknie', () => {
    const starts = candidateStarts('2026-12-02', 1, ctx()); // 06:00–22:00, obsługa 30 min
    expect(starts).toHaveLength(63); // 06:00 … 21:30
    expect(localLabel(starts[0]!)).toBe('06:00');
    expect(localLabel(starts.at(-1)!)).toBe('21:30');
  });
});

describe('evaluateStart', () => {
  it('przyjmuje poprawny start i podaje wolną pojemność', () => {
    const result = evaluateStart(at('2026-12-02', '10:00'), 1, ctx());
    expect(result).toEqual({
      ok: true,
      start: at('2026-12-02', '10:00'),
      end: at('2026-12-02', '10:30'),
      remainingCapacity: 2,
    });
  });

  it.each([
    ['za dużo aut', '2026-12-02', '10:00', 11, 'TOO_MANY_VEHICLES'],
    ['w przeszłości', '2026-11-30', '10:00', 1, 'IN_PAST_OR_TOO_SOON'],
    [
      'przed minimalnym wyprzedzeniem (teraz 08:00 + 2 h)',
      '2026-12-01',
      '09:45',
      1,
      'IN_PAST_OR_TOO_SOON',
    ],
    ['poza horyzontem 21 dni', '2026-12-23', '10:00', 1, 'BEYOND_HORIZON'],
    ['w niedzielę (zamknięte)', '2026-12-06', '10:00', 1, 'OUTSIDE_OPERATING_HOURS'],
    ['przed otwarciem', '2026-12-02', '05:45', 1, 'OUTSIDE_OPERATING_HOURS'],
    ['obsługa kończy się po zamknięciu', '2026-12-02', '21:45', 1, 'OUTSIDE_OPERATING_HOURS'],
    ['poza siatką 15 min', '2026-12-02', '10:10', 1, 'OFF_GRID'],
  ])('odrzuca start %s', (_label, date, time, vehicles, reason) => {
    const result = evaluateStart(at(date, time), vehicles, ctx());
    expect(result).toMatchObject({ ok: false, reason });
  });

  it('dopuszcza start dokładnie na granicy wyprzedzenia i horyzontu', () => {
    expect(evaluateStart(at('2026-12-01', '10:00'), 1, ctx()).ok).toBe(true);
    expect(evaluateStart(at('2026-12-22', '10:00'), 1, ctx()).ok).toBe(true);
  });

  it('odrzuca start nachodzący na blokadę, a dopuszcza styk z jej końcem', () => {
    const closures = [appt('2026-12-02', '12:00', '13:00')];
    expect(evaluateStart(at('2026-12-02', '11:45'), 1, ctx({ closures }))).toMatchObject({
      ok: false,
      reason: 'CLOSURE',
    });
    expect(evaluateStart(at('2026-12-02', '13:00'), 1, ctx({ closures })).ok).toBe(true);
    expect(evaluateStart(at('2026-12-02', '11:30'), 1, ctx({ closures })).ok).toBe(true);
  });

  it('pilnuje limitu lawet w każdym momencie przedziału, nie tylko na starcie', () => {
    // Obsługa 2 aut = 45 min: [10:00, 10:45). Na starcie zajęte 1 miejsce, od 10:30 – 2.
    const appointments = [
      appt('2026-12-02', '09:30', '10:15'),
      appt('2026-12-02', '10:30', '11:00'),
      appt('2026-12-02', '10:30', '11:00'),
    ];
    expect(evaluateStart(at('2026-12-02', '10:00'), 2, ctx({ appointments }))).toMatchObject({
      ok: false,
      reason: 'CAPACITY',
    });
    // Obsługa 1 auta = 30 min: [10:00, 10:30) – kończy się, zanim przyjadą dwie kolejne.
    expect(evaluateStart(at('2026-12-02', '10:00'), 1, ctx({ appointments }))).toMatchObject({
      ok: true,
      remainingCapacity: 1,
    });
  });

  it('bez limitu lawet (null) pilnuje tylko godzin i blokad', () => {
    const appointments = Array.from({ length: 10 }, () => appt('2026-12-02', '10:00', '11:00'));
    const result = evaluateStart(
      at('2026-12-02', '10:00'),
      1,
      ctx({ rules: { ...rules, maxConcurrentTrucks: null }, appointments }),
    );
    expect(result).toMatchObject({ ok: true, remainingCapacity: null });
  });
});

describe('peakConcurrency i mergeIntervals', () => {
  it('nie sumuje przedziałów stykających się końcem z początkiem', () => {
    const range = appt('2026-12-02', '08:00', '12:00');
    const list = [appt('2026-12-02', '09:00', '10:00'), appt('2026-12-02', '10:00', '11:00')];
    expect(peakConcurrency(list, range)).toBe(1);
    expect(peakConcurrency([...list, appt('2026-12-02', '09:30', '10:30')], range)).toBe(2);
    expect(peakConcurrency(list, appt('2026-12-02', '11:00', '12:00'))).toBe(0);
  });

  it('scala nachodzące i stykające się blokady', () => {
    const merged = mergeIntervals([
      appt('2026-12-02', '12:00', '13:00'),
      appt('2026-12-02', '08:00', '10:00'),
      appt('2026-12-02', '09:00', '11:00'),
      appt('2026-12-02', '11:00', '11:30'),
    ]);
    expect(merged).toEqual([
      appt('2026-12-02', '08:00', '11:30'),
      appt('2026-12-02', '12:00', '13:00'),
    ]);
  });
});

describe('daySlots', () => {
  it('pomija terminy zajęte do limitu i zablokowane', () => {
    const appointments = [
      appt('2026-12-02', '10:00', '11:00'),
      appt('2026-12-02', '10:00', '11:00'),
    ];
    const closures = [appt('2026-12-02', '06:00', '09:00')];
    const labels = daySlots('2026-12-02', 1, ctx({ appointments, closures })).map((s) =>
      localLabel(s.start),
    );
    expect(labels[0]).toBe('09:00');
    expect(labels).toContain('09:30'); // [09:30, 10:00) – styk z zajętym przedziałem
    expect(labels).not.toContain('09:45');
    expect(labels).not.toContain('10:30');
    expect(labels).toContain('11:00');
  });
});

describe('dayOccupancy', () => {
  it('zamknięte: niedziela, dzień miniony, poza horyzontem, cały dzień zablokowany', () => {
    expect(dayOccupancy('2026-12-06', 1, ctx()).level).toBe('closed');
    expect(dayOccupancy('2026-11-30', 1, ctx()).level).toBe('closed');
    expect(dayOccupancy('2026-12-23', 1, ctx()).level).toBe('closed');
    const closures = [{ start: at('2026-12-02', '00:00'), end: at('2026-12-03', '00:00') }];
    expect(dayOccupancy('2026-12-02', 1, ctx({ closures })).level).toBe('closed');
  });

  it('wolne, gdy pusto; pełne, gdy nie ma żadnego startu', () => {
    expect(dayOccupancy('2026-12-02', 1, ctx())).toMatchObject({
      level: 'free',
      freeSlotCount: 63,
      utilization: 0,
    });
    const allDay = appt('2026-12-02', '06:00', '22:00');
    expect(dayOccupancy('2026-12-02', 1, ctx({ appointments: [allDay, allDay] }))).toMatchObject({
      level: 'full',
      freeSlotCount: 0,
      utilization: 1,
    });
  });

  it('ograniczone od 70% wykorzystania pojemności dnia', () => {
    // Sobota 06:00–14:00 = 480 min × limit 2 = 960 lawetominut; 06:00–13:00 ×1 + 06:00–06:30 …
    const sat = '2026-12-05';
    const appointments = [appt(sat, '06:00', '14:00'), appt(sat, '06:00', '09:30')]; // 480 + 210 = 690 (72%)
    const result = dayOccupancy(sat, 1, ctx({ appointments }));
    expect(result.level).toBe('limited');
    expect(result.utilization).toBeCloseTo(690 / 960);
    const lighter = [appt(sat, '06:00', '14:00'), appt(sat, '06:00', '07:00')]; // 540 / 960 = 56%
    expect(dayOccupancy(sat, 1, ctx({ appointments: lighter })).level).toBe('free');
  });

  it('dzień dzisiejszy po ostatnim możliwym starcie jest zamknięty, a nie pełny', () => {
    const lateNow = new Date('2026-12-01T20:00:00Z'); // 21:00 lokalnie, wyprzedzenie 2 h
    expect(dayOccupancy('2026-12-01', 1, ctx({ now: lateNow })).level).toBe('closed');
  });

  it('bez limitu lawet nie ma poziomu ograniczonego', () => {
    const appointments = Array.from({ length: 5 }, () => appt('2026-12-02', '06:00', '22:00'));
    const result = dayOccupancy(
      '2026-12-02',
      1,
      ctx({ rules: { ...rules, maxConcurrentTrucks: null }, appointments }),
    );
    expect(result).toMatchObject({ level: 'free', utilization: null });
  });
});

describe('suggestSlots', () => {
  it('proponuje najbliższe wolne terminy względem żądanego startu', () => {
    const busy = appt('2026-12-02', '10:00', '11:00');
    const suggestions = suggestSlots(
      at('2026-12-02', '10:15'),
      1,
      ctx({ appointments: [busy, busy] }),
    );
    expect(suggestions.map((s) => localLabel(s.start))).toEqual(['09:30', '11:00', '09:15']);
  });

  it('przechodzi na kolejne dni, gdy dzień jest pełny, i pomija niedzielę', () => {
    const sat = '2026-12-05';
    const allDay = appt(sat, '06:00', '14:00');
    const suggestions = suggestSlots(at(sat, '10:00'), 1, ctx({ appointments: [allDay, allDay] }));
    expect(suggestions).toHaveLength(3);
    expect(suggestions.map((s) => format(new TZDate(s.start, TZ), 'yyyy-MM-dd HH:mm'))).toEqual([
      '2026-12-07 06:00',
      '2026-12-07 06:15',
      '2026-12-07 06:30',
    ]);
  });

  it('nie proponuje terminów z przeszłości ani poza horyzontem', () => {
    const suggestions = suggestSlots(at('2026-11-20', '10:00'), 1, ctx());
    expect(suggestions.every((s) => s.start.getTime() >= NOW.getTime() + 2 * 3_600_000)).toBe(true);
    expect(
      suggestSlots(at('2026-12-22', '22:00'), 1, ctx()).every(
        (s) => s.start < at('2026-12-23', '00:00'),
      ),
    ).toBe(true);
  });
});

describe('zmiana czasu (DST, Europe/Warsaw)', () => {
  // Plac całodobowy, siatka i obsługa po 60 min, horyzont rok – izolujemy wpływ DST.
  const allDay: EngineOperatingDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    isClosed: false,
    opensAtMinute: 0,
    closesAtMinute: 1440,
  }));
  const dstCtx = ctx({
    rules: {
      ...rules,
      slotGranularityMinutes: 60,
      baseHandlingMinutes: 60,
      minutesPerVehicle: null,
      bookingHorizonDays: 365,
    },
    operatingHours: allDay,
    now: new Date('2026-03-01T00:00:00Z'),
  });

  it('doba 29.03.2026 (przejście na czas letni) ma 23 godziny', () => {
    const { start, end } = localDayBounds('2026-03-29', TZ);
    expect(start.toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(23);
  });

  it('29.03: 23 starty, bez nieistniejącej godziny 02:00', () => {
    const labels = daySlots('2026-03-29', 1, dstCtx).map((s) => localLabel(s.start));
    expect(labels).toHaveLength(23);
    expect(labels).not.toContain('02:00');
    expect(labels.slice(0, 3)).toEqual(['00:00', '01:00', '03:00']);
  });

  it('25.10: 25 startów, godzina 02:00 występuje dwa razy', () => {
    const labels = daySlots('2026-10-25', 1, dstCtx).map((s) => localLabel(s.start));
    expect(labels).toHaveLength(25);
    expect(labels.filter((l) => l === '02:00')).toHaveLength(2);
  });

  it('zwykły dzień obok zmiany ma 24 starty', () => {
    expect(daySlots('2026-03-28', 1, dstCtx)).toHaveLength(24);
  });

  it('06:00 lokalnie to 05:00Z przed zmianą i 04:00Z po niej', () => {
    const before = operatingWindow('2026-03-28', { rules, operatingHours: weekHours });
    const after = operatingWindow('2026-03-30', { rules, operatingHours: weekHours });
    expect(before?.start.toISOString()).toBe('2026-03-28T05:00:00.000Z');
    expect(after?.start.toISOString()).toBe('2026-03-30T04:00:00.000Z');
  });

  it('obsługa przechodząca przez zmianę czasu trwa tyle, ile wynika z reguł (czas rzeczywisty)', () => {
    const start = localTimeToInstant('2026-03-29', 60, TZ); // 01:00 CET
    const result = evaluateStart(start, 1, {
      ...dstCtx,
      rules: { ...dstCtx.rules, baseHandlingMinutes: 120 },
    });
    expect(result.ok).toBe(true);
    expect(localLabel(result.end)).toBe('04:00'); // 2 h później, ale zegar przeskoczył o godzinę
  });

  it('limit lawet działa poprawnie w podwojonej godzinie 25.10', () => {
    const firstTwo = localTimeToInstant('2026-10-25', 120, TZ); // pierwsza 02:00 (CEST)
    const busy = { start: firstTwo, end: new Date(firstTwo.getTime() + 3_600_000) };
    const labels = daySlots('2026-10-25', 1, { ...dstCtx, appointments: [busy, busy] }).map((s) =>
      localLabel(s.start),
    );
    expect(labels.filter((l) => l === '02:00')).toHaveLength(1); // druga 02:00 (CET) wolna
  });
});
