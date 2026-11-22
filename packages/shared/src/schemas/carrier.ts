import { z } from 'zod';
import { CarrierCompanyStatus } from '../enums/index.js';
import { isValidNip, normalizeNip } from '../nip/nip.js';
import {
  appointmentDetailsShape,
  appointmentListQuerySchema,
  checkVinRules,
} from './appointment.js';
import {
  emailSchema,
  isoDateSchema,
  optionalText,
  phoneSchema,
  plateSchema,
  requiredText,
  uuidSchema,
} from './common.js';
import { vinListSchema } from './vin.js';

export const carrierCompanyStatusSchema = z.enum(CarrierCompanyStatus);

export const nipSchema = z
  .string()
  .transform(normalizeNip)
  .refine(isValidNip, { message: 'Niepoprawny NIP (10 cyfr z poprawną sumą kontrolną).' });

/** Powody blokady rezerwacji przewoźnika (wygasłe OCP lub umowa, firma zawieszona). */
export const CarrierProblem = {
  SUSPENDED: 'SUSPENDED',
  CONTRACT_EXPIRED: 'CONTRACT_EXPIRED',
  OCP_EXPIRED: 'OCP_EXPIRED',
} as const;
export type CarrierProblem = (typeof CarrierProblem)[keyof typeof CarrierProblem];

/** Ostrzeżenia (rezerwacja możliwa): OCP lub umowa wygasa w ciągu 14 dni. */
export const CarrierWarning = {
  OCP_EXPIRING: 'OCP_EXPIRING',
  CONTRACT_EXPIRING: 'CONTRACT_EXPIRING',
} as const;
export type CarrierWarning = (typeof CarrierWarning)[keyof typeof CarrierWarning];

export const carrierEligibilitySchema = z.object({
  canBook: z.boolean(),
  problems: z.array(z.enum(CarrierProblem)),
  warnings: z.array(z.enum(CarrierWarning)),
  /** Dni do końca ważności (ujemne = po terminie). */
  ocpDaysLeft: z.number().int(),
  contractDaysLeft: z.number().int(),
});
export type CarrierEligibility = z.infer<typeof carrierEligibilitySchema>;

const carrierCompanyShape = {
  name: requiredText(200, 'Nazwa firmy'),
  nip: nipSchema,
  status: carrierCompanyStatusSchema,
  contractValidUntil: isoDateSchema,
  ocpInsurer: requiredText(200, 'Ubezpieczyciel OCP'),
  ocpPolicyNumber: requiredText(100, 'Numer polisy OCP'),
  ocpSumInsured: z
    .number({ message: 'Suma ubezpieczenia musi być liczbą.' })
    .positive({ message: 'Suma ubezpieczenia musi być większa od zera.' })
    .max(1_000_000_000),
  ocpValidUntil: isoDateSchema,
  contactEmail: emailSchema,
  phone: phoneSchema,
  notes: optionalText(2000, 'Notatki'),
};

/** `POST /admin/carriers`. */
export const createCarrierCompanyRequestSchema = z.object(carrierCompanyShape);
export type CreateCarrierCompanyRequest = z.infer<typeof createCarrierCompanyRequestSchema>;

/** `PATCH /admin/carriers/:id` – dowolny podzbiór pól. */
export const updateCarrierCompanyRequestSchema = z
  .object(carrierCompanyShape)
  .partial()
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: 'Brak zmian do zapisania.',
  });
export type UpdateCarrierCompanyRequest = z.infer<typeof updateCarrierCompanyRequestSchema>;

export const carrierCompanyResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  nip: z.string(),
  status: carrierCompanyStatusSchema,
  contractValidUntil: z.iso.date(),
  ocpInsurer: z.string(),
  ocpPolicyNumber: z.string(),
  ocpSumInsured: z.number(),
  ocpValidUntil: z.iso.date(),
  contactEmail: z.string(),
  phone: z.string(),
  notes: z.string().nullable(),
  eligibility: carrierEligibilitySchema,
  userCount: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type CarrierCompanyResponse = z.infer<typeof carrierCompanyResponseSchema>;

// ───────────────────────────── Kierowcy i lawety (panel przewoźnika) ─────────────────────────────

export const driverRequestSchema = z.object({
  name: requiredText(100, 'Imię i nazwisko'),
  phone: phoneSchema,
});
export type DriverRequest = z.infer<typeof driverRequestSchema>;

export const driverResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  phone: z.string(),
});
export type DriverResponse = z.infer<typeof driverResponseSchema>;

export const truckRequestSchema = z.object({
  truckPlate: plateSchema,
  trailerPlate: z.preprocess((v) => (v === '' ? null : v), plateSchema.nullable().optional()),
});
export type TruckRequest = z.infer<typeof truckRequestSchema>;

export const truckResponseSchema = z.object({
  id: uuidSchema,
  truckPlate: z.string(),
  trailerPlate: z.string().nullable(),
});
export type TruckResponse = z.infer<typeof truckResponseSchema>;

// ───────────────────────────── Awizacje przewoźnika ─────────────────────────────

/**
 * `POST /carrier/appointments` – dane kontaktowe i firma z konta. Firma aktywna z ważną umową
 * i OCP → awizacja od razu potwierdzona (albo czeka na dyspozytora, gdy plac tego wymaga).
 */
export const carrierAppointmentRequestSchema = z
  .object({ ...appointmentDetailsShape, yardId: uuidSchema.optional() })
  .superRefine(checkVinRules);
export type CarrierAppointmentRequest = z.input<typeof carrierAppointmentRequestSchema>;
export type CarrierAppointment = z.output<typeof carrierAppointmentRequestSchema>;

/** `GET /carrier/appointments` – filtry jak u personelu, bez wyboru firmy (zawsze własna). */
export const carrierAppointmentListQuerySchema = appointmentListQuerySchema;
export type CarrierAppointmentListQuery = z.infer<typeof carrierAppointmentListQuerySchema>;

/**
 * `PATCH /carrier/appointments/:id` – dane awizacji i przełożenie (do terminu zmian). Przełożenie
 * zachowuje status, chyba że plac wymaga zatwierdzenia – wtedy wraca do weryfikacji.
 */
export const carrierUpdateAppointmentRequestSchema = z
  .object({
    startAt: appointmentDetailsShape.startAt.optional(),
    vehicleCount: appointmentDetailsShape.vehicleCount.optional(),
    vins: vinListSchema.optional(),
    truckPlate: plateSchema.optional(),
    trailerPlate: plateSchema.nullable().optional(),
    driverName: requiredText(100, 'Imię i nazwisko kierowcy').nullable().optional(),
    driverPhone: phoneSchema.nullable().optional(),
    carrierNote: requiredText(1000, 'Notatka').nullable().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: 'Brak zmian do zapisania.',
  });
export type CarrierUpdateAppointmentRequest = z.infer<typeof carrierUpdateAppointmentRequestSchema>;
