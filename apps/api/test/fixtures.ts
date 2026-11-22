import { computeNipCheckDigit } from '@yardslot/shared';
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
    requireDispatcherApproval: boolean;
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

/** Losowy NIP z poprawną sumą kontrolną (fikcyjny). */
export function randomNip(): string {
  for (;;) {
    const firstNine = Array.from({ length: 9 }, (_, i) =>
      i === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10),
    ).join('');
    const check = computeNipCheckDigit(firstNine);
    if (check !== null) return `${firstNine}${check}`;
  }
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

/** Firma przewozowa (fikcyjna): domyślnie aktywna, umowa i OCP ważne rok. */
export async function createCarrierCompany(
  prisma: PrismaService,
  overrides: Partial<{
    name: string;
    status: 'ACTIVE' | 'SUSPENDED';
    contractValidUntil: Date;
    ocpValidUntil: Date;
  }> = {},
) {
  return prisma.carrierCompany.create({
    data: {
      name: overrides.name ?? 'Fikcyjny Przewoźnik Sp. z o.o.',
      nip: randomNip(),
      status: overrides.status ?? 'ACTIVE',
      contractValidUntil: overrides.contractValidUntil ?? inDays(365),
      ocpInsurer: 'Fikcyjne Towarzystwo Ubezpieczeń',
      ocpPolicyNumber: 'OCP/TEST/1',
      ocpSumInsured: 500_000,
      ocpValidUntil: overrides.ocpValidUntil ?? inDays(365),
      contactEmail: 'biuro@example.com',
      phone: '+48 500 000 000',
    },
  });
}
