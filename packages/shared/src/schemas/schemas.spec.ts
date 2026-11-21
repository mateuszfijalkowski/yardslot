import { describe, expect, it } from 'vitest';
import {
  appointmentListQuerySchema,
  createGuestAppointmentRequestSchema,
  operatingHoursWeekSchema,
  yardRulesSchema,
} from '../index.js';

const validGuest = {
  type: 'DELIVERY',
  startAt: '2026-12-01T08:00:00+01:00',
  vehicleCount: 2,
  documentNumber: 'WZ/2026/001',
  truckPlate: 'wx 1234a',
  contactName: 'Jan Testowy',
  contactEmail: 'Jan@Example.com',
  companyName: 'Fikcyjny Transport Sp. z o.o.',
};

describe('createGuestAppointmentRequestSchema', () => {
  it('normalizuje rejestrację, e-mail i puste pola opcjonalne', () => {
    const parsed = createGuestAppointmentRequestSchema.parse({ ...validGuest, trailerPlate: '' });
    expect(parsed.truckPlate).toBe('WX1234A');
    expect(parsed.trailerPlate).toBeUndefined();
    expect(parsed.contactEmail).toBe('jan@example.com');
    expect(parsed.vins).toEqual([]);
  });

  it('DELIVERY: VIN-y opcjonalne, ale nie więcej niż aut', () => {
    const result = createGuestAppointmentRequestSchema.safeParse({
      ...validGuest,
      vehicleCount: 1,
      vins: ['1M8GDM9AXKP042788', '1HGCM82633A004352'],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['vins']);
  });

  it('PICKUP: liczba VIN-ów musi równać się liczbie aut', () => {
    const result = createGuestAppointmentRequestSchema.safeParse({
      ...validGuest,
      type: 'PICKUP',
      vins: ['1M8GDM9AXKP042788'],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(
      'Przy odbiorze podaj VIN każdego auta (liczba VIN-ów = liczba aut).',
    );
  });

  it('odrzuca zduplikowany VIN ze ścieżką do pozycji', () => {
    const result = createGuestAppointmentRequestSchema.safeParse({
      ...validGuest,
      type: 'PICKUP',
      vins: ['1M8GDM9AXKP042788', '1m8gdm9axkp042788'],
    });
    expect(result.error?.issues[0]?.path).toEqual(['vins', 1]);
  });

  it('wymaga strefy czasowej w dacie startu', () => {
    const result = createGuestAppointmentRequestSchema.safeParse({
      ...validGuest,
      startAt: '2026-12-01T08:00:00',
    });
    expect(result.success).toBe(false);
  });
});

describe('operatingHoursWeekSchema', () => {
  const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    isClosed: weekday === 7,
    opensAt: weekday === 7 ? null : '06:00',
    closesAt: weekday === 7 ? null : '22:00',
  }));

  it('akceptuje pełny tydzień z zamkniętą niedzielą', () => {
    expect(operatingHoursWeekSchema.safeParse(week).success).toBe(true);
  });

  it('odrzuca zamknięcie przed otwarciem, brak dnia i dzień zamknięty z godzinami', () => {
    const swapped = week.map((d) => (d.weekday === 1 ? { ...d, closesAt: '05:00' } : d));
    expect(operatingHoursWeekSchema.safeParse(swapped).success).toBe(false);
    expect(operatingHoursWeekSchema.safeParse(week.slice(1)).success).toBe(false);
    const closedWithHours = week.map((d) => (d.weekday === 7 ? { ...d, opensAt: '08:00' } : d));
    expect(operatingHoursWeekSchema.safeParse(closedWithHours).success).toBe(false);
  });
});

describe('yardRulesSchema', () => {
  const rules = {
    maxConcurrentTrucks: 4,
    baseHandlingMinutes: 20,
    minutesPerVehicle: 10,
    slotGranularityMinutes: 15,
    maxVehiclesPerAppointment: 10,
    bookingHorizonDays: 21,
    minLeadTimeHours: 2,
    cancellationCutoffHours: 2,
    lateToleranceMinutes: 30,
    noShowAfterMinutes: 60,
    guestDataRetentionDays: 90,
  };

  it('akceptuje przykładowe reguły i tryb bez limitów (null)', () => {
    expect(yardRulesSchema.safeParse(rules).success).toBe(true);
    expect(
      yardRulesSchema.safeParse({ ...rules, maxConcurrentTrucks: null, minutesPerVehicle: null })
        .success,
    ).toBe(true);
  });

  it('odrzuca siatkę spoza listy i no-show krótszy niż tolerancja', () => {
    expect(yardRulesSchema.safeParse({ ...rules, slotGranularityMinutes: 7 }).success).toBe(false);
    expect(yardRulesSchema.safeParse({ ...rules, noShowAfterMinutes: 10 }).success).toBe(false);
  });
});

describe('appointmentListQuerySchema', () => {
  it('przyjmuje statusy jako listę CSV i powtarzany parametr; ustawia domyślne', () => {
    expect(appointmentListQuerySchema.parse({ status: 'CONFIRMED,CHECKED_IN' })).toMatchObject({
      status: ['CONFIRMED', 'CHECKED_IN'],
      page: 1,
      pageSize: 20,
      sort: 'startAt',
      order: 'asc',
    });
    expect(appointmentListQuerySchema.parse({ status: ['NO_SHOW', 'REJECTED'] }).status).toEqual([
      'NO_SHOW',
      'REJECTED',
    ]);
  });

  it('odrzuca nieznany status i odwrócony zakres dat', () => {
    expect(appointmentListQuerySchema.safeParse({ status: 'FOO' }).success).toBe(false);
    expect(
      appointmentListQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success,
    ).toBe(false);
  });
});
