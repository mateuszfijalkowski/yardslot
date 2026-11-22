import { z } from 'zod';
import {
  isoDateTimeSchema,
  requiredText,
  timeOfDaySchema,
  timeOfDayToMinutes,
  uuidSchema,
} from './common.js';

/** Strefa IANA rozpoznawana przez środowisko (Intl), np. `Europe/Warsaw`. */
export const timezoneSchema = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { message: 'Nieznana strefa czasowa.' },
);

export const SLOT_GRANULARITIES = [5, 10, 15, 20, 30, 60] as const;

/** Pola reguł dostępności placu (edytowane przez admina). */
export const yardRulesShape = {
  /** `null` = brak limitu lawet jednocześnie. */
  maxConcurrentTrucks: z.number().int().min(1).max(100).nullable(),
  baseHandlingMinutes: z.number().int().min(0).max(480),
  /** `null` = stały czas obsługi niezależny od liczby aut. */
  minutesPerVehicle: z.number().int().min(0).max(120).nullable(),
  slotGranularityMinutes: z
    .number()
    .int()
    .refine((g) => (SLOT_GRANULARITIES as readonly number[]).includes(g), {
      message: `Siatka startów: jedna z wartości ${SLOT_GRANULARITIES.join(', ')} min.`,
    }),
  maxVehiclesPerAppointment: z.number().int().min(1).max(50),
  bookingHorizonDays: z.number().int().min(1).max(365),
  minLeadTimeHours: z.number().int().min(0).max(168),
  cancellationCutoffHours: z.number().int().min(0).max(168),
  lateToleranceMinutes: z.number().int().min(0).max(240),
  noShowAfterMinutes: z.number().int().min(0).max(1440),
  /** RODO: po ilu dniach od awizacji anonimizujemy dane osobowe (kierowca, kontakt, uwagi). */
  personalDataRetentionDays: z.number().int().min(1).max(3650),
  /** Awizacje przewoźników czekają na zatwierdzenie dyspozytora (zamiast auto-potwierdzenia). */
  requireDispatcherApproval: z.boolean(),
};

export const yardRulesSchema = z
  .object(yardRulesShape)
  .refine((r) => r.noShowAfterMinutes >= r.lateToleranceMinutes, {
    path: ['noShowAfterMinutes'],
    message: 'Czas do oznaczenia „nie przyjechał” nie może być krótszy niż tolerancja spóźnienia.',
  });
export type YardRules = z.infer<typeof yardRulesSchema>;

export const operatingHoursDaySchema = z
  .object({
    /** ISO 8601: 1 = poniedziałek … 7 = niedziela. */
    weekday: z.number().int().min(1).max(7),
    isClosed: z.boolean(),
    opensAt: timeOfDaySchema.nullable(),
    closesAt: timeOfDaySchema.nullable(),
  })
  .superRefine((day, ctx) => {
    if (day.isClosed) {
      if (day.opensAt !== null || day.closesAt !== null) {
        ctx.addIssue({ code: 'custom', message: 'Dzień zamknięty nie ma godzin pracy.' });
      }
      return;
    }
    if (day.opensAt === null || day.closesAt === null) {
      ctx.addIssue({ code: 'custom', message: 'Podaj godzinę otwarcia i zamknięcia.' });
      return;
    }
    if (timeOfDayToMinutes(day.opensAt) >= timeOfDayToMinutes(day.closesAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['closesAt'],
        message: 'Godzina zamknięcia musi być późniejsza niż otwarcia.',
      });
    }
  });
export type OperatingHoursDay = z.infer<typeof operatingHoursDaySchema>;

/** Pełny tydzień: dokładnie 7 dni, każdy dzień tygodnia raz. */
export const operatingHoursWeekSchema = z
  .array(operatingHoursDaySchema)
  .length(7, { message: 'Podaj godziny dla wszystkich 7 dni tygodnia.' })
  .refine((days) => new Set(days.map((d) => d.weekday)).size === 7, {
    message: 'Każdy dzień tygodnia może wystąpić tylko raz.',
  });

export const updateOperatingHoursRequestSchema = z.object({ days: operatingHoursWeekSchema });
export type UpdateOperatingHoursRequest = z.infer<typeof updateOperatingHoursRequestSchema>;

export const yardResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  timezone: z.string(),
  address: z.string(),
  isActive: z.boolean(),
  rules: z.object(yardRulesShape),
  operatingHours: z.array(operatingHoursDaySchema),
  updatedAt: z.iso.datetime(),
});
export type YardResponse = z.infer<typeof yardResponseSchema>;

/** PATCH placu: dane podstawowe i/lub dowolny podzbiór reguł (spójność reguł sprawdza serwis). */
export const updateYardRequestSchema = z
  .object({
    name: requiredText(120, 'Nazwa').optional(),
    address: requiredText(300, 'Adres').optional(),
    timezone: timezoneSchema.optional(),
    rules: z.object(yardRulesShape).partial().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: 'Brak zmian do zapisania.',
  });
export type UpdateYardRequest = z.infer<typeof updateYardRequestSchema>;

export const closureRequestSchema = z
  .object({
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema,
    reason: requiredText(200, 'Powód'),
  })
  .refine((c) => Date.parse(c.endsAt) > Date.parse(c.startsAt), {
    path: ['endsAt'],
    message: 'Koniec blokady musi być późniejszy niż początek.',
  });
export type ClosureRequest = z.infer<typeof closureRequestSchema>;

export const closureResponseSchema = z.object({
  id: uuidSchema,
  yardId: uuidSchema,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  reason: z.string(),
  createdAt: z.iso.datetime(),
});
export type ClosureResponse = z.infer<typeof closureResponseSchema>;

export const closureListQuerySchema = z.object({
  from: isoDateTimeSchema.optional(),
  to: isoDateTimeSchema.optional(),
});
export type ClosureListQuery = z.infer<typeof closureListQuerySchema>;

/** `GET /admin/yards/:id/impact` – podgląd wpływu blokady: aktywne awizacje w przedziale. */
export const yardImpactQuerySchema = z
  .object({ from: isoDateTimeSchema, to: isoDateTimeSchema })
  .refine((v) => Date.parse(v.to) > Date.parse(v.from), {
    path: ['to'],
    message: 'Koniec musi być późniejszy niż początek.',
  });
export type YardImpactQuery = z.infer<typeof yardImpactQuerySchema>;

export const yardImpactResponseSchema = z.object({
  total: z.number().int(),
  /** Pierwsze 50 kolidujących awizacji (do listy w oknie potwierdzenia). */
  items: z.array(
    z.object({
      id: uuidSchema,
      referenceNumber: z.string(),
      status: z.string(),
      startAt: z.iso.datetime(),
      endAt: z.iso.datetime(),
      truckPlate: z.string(),
      company: z.string(),
    }),
  ),
});
export type YardImpactResponse = z.infer<typeof yardImpactResponseSchema>;

/** Informacje o placu dla formularza rezerwacji – bez limitów wewnętrznych i danych personelu. */
export const yardInfoResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  address: z.string(),
  timezone: z.string(),
  slotGranularityMinutes: z.number().int(),
  maxVehiclesPerAppointment: z.number().int(),
  bookingHorizonDays: z.number().int(),
  minLeadTimeHours: z.number().int(),
  cancellationCutoffHours: z.number().int(),
  /** Nowa awizacja czeka na zatwierdzenie dyspozytora (komunikat w formularzu). */
  requireDispatcherApproval: z.boolean(),
  operatingHours: z.array(operatingHoursDaySchema),
});
export type YardInfoResponse = z.infer<typeof yardInfoResponseSchema>;
