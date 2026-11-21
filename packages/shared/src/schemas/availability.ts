import { z } from 'zod';
import { AppointmentType, OccupancyLevel } from '../enums/index.js';
import { isoDateSchema, uuidSchema } from './common.js';

/** Maksymalny zakres jednego zapytania o dostępność (widok miesiąca + zapas). */
export const AVAILABILITY_MAX_RANGE_DAYS = 62;

const vehicleCountQuery = z.coerce
  .number({ message: 'Liczba aut musi być liczbą.' })
  .int()
  .min(1, { message: 'Liczba aut musi wynosić co najmniej 1.' })
  .max(50)
  .default(1);

export const occupancyLevelSchema = z.enum(OccupancyLevel);

/** `GET /public/availability?from&to&vehicleCount` – poziomy zajętości dni (bez danych osobowych). */
export const availabilityQuerySchema = z
  .object({
    yardId: uuidSchema.optional(),
    from: isoDateSchema,
    to: isoDateSchema,
    vehicleCount: vehicleCountQuery,
  })
  .refine((q) => q.to >= q.from, { path: ['to'], message: 'Data „do” nie może być przed „od”.' })
  .refine(
    (q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 < AVAILABILITY_MAX_RANGE_DAYS,
    { path: ['to'], message: `Zakres może mieć najwyżej ${AVAILABILITY_MAX_RANGE_DAYS} dni.` },
  );
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

export const dayAvailabilitySchema = z.object({
  date: isoDateSchema,
  level: occupancyLevelSchema,
  /** Liczba możliwych godzin startu dla podanej liczby aut. */
  freeSlotCount: z.number().int().nonnegative(),
});
export type DayAvailability = z.infer<typeof dayAvailabilitySchema>;

export const availabilityResponseSchema = z.object({
  yardId: uuidSchema,
  timezone: z.string(),
  vehicleCount: z.number().int(),
  durationMinutes: z.number().int(),
  days: z.array(dayAvailabilitySchema),
});
export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>;

/** `GET /public/availability/slots?date&type&vehicleCount` – możliwe godziny startu w danym dniu. */
export const slotsQuerySchema = z.object({
  yardId: uuidSchema.optional(),
  date: isoDateSchema,
  /** Typ nie wpływa na dostępność (czas obsługi zależy tylko od liczby aut) – przyjmowany dla zgodności. */
  type: z.enum(AppointmentType).optional(),
  vehicleCount: vehicleCountQuery,
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const slotSchema = z.object({
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** Ile jeszcze lawet zmieści się w najciaśniejszym momencie przedziału; `null` = bez limitu. */
  remainingCapacity: z.number().int().nonnegative().nullable(),
});
export type Slot = z.infer<typeof slotSchema>;

export const slotsResponseSchema = z.object({
  yardId: uuidSchema,
  date: isoDateSchema,
  timezone: z.string(),
  durationMinutes: z.number().int(),
  level: occupancyLevelSchema,
  slots: z.array(slotSchema),
});
export type SlotsResponse = z.infer<typeof slotsResponseSchema>;

/** Powód niedostępności terminu (409 `SLOT_UNAVAILABLE`). */
export const SlotUnavailableReason = {
  IN_PAST_OR_TOO_SOON: 'IN_PAST_OR_TOO_SOON',
  BEYOND_HORIZON: 'BEYOND_HORIZON',
  OFF_GRID: 'OFF_GRID',
  OUTSIDE_OPERATING_HOURS: 'OUTSIDE_OPERATING_HOURS',
  CLOSURE: 'CLOSURE',
  CAPACITY: 'CAPACITY',
  TOO_MANY_VEHICLES: 'TOO_MANY_VEHICLES',
} as const;
export type SlotUnavailableReason =
  (typeof SlotUnavailableReason)[keyof typeof SlotUnavailableReason];

export const slotConflictDetailsSchema = z.object({
  reason: z.enum(SlotUnavailableReason),
  /** Najbliższe wolne terminy o tej samej długości. */
  suggestions: z.array(slotSchema),
});
export type SlotConflictDetails = z.infer<typeof slotConflictDetailsSchema>;
