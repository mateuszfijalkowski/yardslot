import {
  addLocalDays,
  localDateOf,
  localTimeToInstant,
} from '../src/modules/availability/domain/local-time.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

export const TZ = 'Europe/Warsaw';

/** Plac testowy: codziennie 06:00–22:00, limit 2 lawet, obsługa 20 + 10 min/auto, siatka 15 min. */
export async function createYard(
  prisma: PrismaService,
  overrides: Partial<{
    maxConcurrentTrucks: number | null;
    minLeadTimeHours: number;
    bookingHorizonDays: number;
    cancellationCutoffHours: number;
  }> = {},
) {
  return prisma.yard.create({
    data: {
      name: 'Plac testowy',
      timezone: TZ,
      address: 'ul. Testowa 1, 00-000 Testowo',
      maxConcurrentTrucks: 2,
      baseHandlingMinutes: 20,
      minutesPerVehicle: 10,
      slotGranularityMinutes: 15,
      maxVehiclesPerAppointment: 10,
      bookingHorizonDays: 21,
      minLeadTimeHours: 2,
      cancellationCutoffHours: 2,
      lateToleranceMinutes: 30,
      noShowAfterMinutes: 60,
      ...overrides,
      operatingHours: {
        create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          weekday,
          isClosed: false,
          opensAtMinute: 360,
          closesAtMinute: 1320,
        })),
      },
    },
    include: { operatingHours: true },
  });
}

/** Dzień lokalny placu za `days` dni od dziś (`YYYY-MM-DD`). */
export function localDay(days: number): string {
  return addLocalDays(localDateOf(new Date(), TZ), days);
}

/** Moment z godziny lokalnej w danym dniu, np. at(localDay(2), '10:00'). */
export function at(date: string, time: string): Date {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return localTimeToInstant(date, h * 60 + m, TZ);
}
