import { z } from 'zod';
import {
  ActorType,
  AppointmentAction,
  AppointmentStatus,
  AppointmentType,
} from '../enums/index.js';
import {
  emailSchema,
  isoDateSchema,
  isoDateTimeSchema,
  optionalText,
  paginatedSchema,
  paginationQuerySchema,
  phoneSchema,
  plateSchema,
  requiredText,
  uuidSchema,
} from './common.js';
import { vinListSchema, vinSchema } from './vin.js';

export const appointmentTypeSchema = z.enum(AppointmentType);
export const appointmentStatusSchema = z.enum(AppointmentStatus);

/** Pusty string z formularza = brak wartości. */
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);
const optionalPlate = z.preprocess(emptyToUndefined, plateSchema.optional());
const optionalPhone = z.preprocess(emptyToUndefined, phoneSchema.optional());

export const vehicleCountSchema = z
  .number({ message: 'Liczba aut musi być liczbą.' })
  .int()
  .min(1, { message: 'Liczba aut musi wynosić co najmniej 1.' })
  .max(50, { message: 'Liczba aut może wynosić najwyżej 50.' });

/**
 * Reguły VIN zależne od typu: PICKUP – VIN-y wymagane, liczba = liczba aut;
 * DELIVERY – opcjonalne przy rezerwacji, ale nie więcej niż aut.
 * Limit `maxVehiclesPerAppointment` pochodzi z konfiguracji placu – sprawdza go serwer.
 */
export function checkVinRules(
  value: { type: AppointmentType; vehicleCount: number; vins: readonly string[] },
  ctx: z.RefinementCtx,
): void {
  if (value.vins.length > value.vehicleCount) {
    ctx.addIssue({
      code: 'custom',
      path: ['vins'],
      message: `Podano ${value.vins.length} VIN-ów, a liczba aut to ${value.vehicleCount}.`,
    });
  }
  if (value.type === AppointmentType.PICKUP && value.vins.length !== value.vehicleCount) {
    ctx.addIssue({
      code: 'custom',
      path: ['vins'],
      message: 'Przy odbiorze podaj VIN każdego auta (liczba VIN-ów = liczba aut).',
    });
  }
}

export const appointmentDetailsShape = {
  type: appointmentTypeSchema,
  startAt: isoDateTimeSchema,
  vehicleCount: vehicleCountSchema,
  documentNumber: requiredText(50, 'Numer dokumentu'),
  vins: vinListSchema.default([]),
  truckPlate: plateSchema,
  trailerPlate: optionalPlate,
  driverName: optionalText(100, 'Imię i nazwisko kierowcy'),
  driverPhone: optionalPhone,
  carrierNote: optionalText(1000, 'Notatka'),
};

/** `POST /public/appointments` – rezerwacja gościa (bez konta). */
export const createGuestAppointmentRequestSchema = z
  .object({
    ...appointmentDetailsShape,
    /** Domyślnie główny plac (UI obsługuje na start jeden plac). */
    yardId: uuidSchema.optional(),
    contactName: requiredText(100, 'Imię i nazwisko'),
    contactEmail: emailSchema,
    companyName: requiredText(200, 'Nazwa firmy'),
    /** Honeypot: pole ukryte w formularzu. Wypełnione = bot. */
    website: z.string().max(200).optional(),
  })
  .superRefine(checkVinRules);
export type CreateGuestAppointmentRequest = z.input<typeof createGuestAppointmentRequestSchema>;
export type CreateGuestAppointment = z.output<typeof createGuestAppointmentRequestSchema>;

export const createAppointmentResponseSchema = z.object({
  id: uuidSchema,
  referenceNumber: z.string(),
  status: appointmentStatusSchema,
  type: appointmentTypeSchema,
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  vehicleCount: z.number().int(),
  checkInCode: z.string(),
  /** Token linku zarządzania – zwracany tylko raz (w bazie jest wyłącznie jego hash). */
  manageToken: z.string(),
  manageTokenExpiresAt: z.iso.datetime(),
});
export type CreateAppointmentResponse = z.infer<typeof createAppointmentResponseSchema>;

const personRefSchema = z.object({
  id: uuidSchema,
  firstName: z.string(),
  lastName: z.string(),
});

/** Pełne dane awizacji dla personelu. */
export const appointmentResponseSchema = z.object({
  id: uuidSchema,
  referenceNumber: z.string(),
  yardId: uuidSchema,
  type: appointmentTypeSchema,
  status: appointmentStatusSchema,
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  vehicleCount: z.number().int(),
  documentNumber: z.string(),
  vins: z.array(z.string()),
  truckPlate: z.string(),
  trailerPlate: z.string().nullable(),
  driverName: z.string().nullable(),
  driverPhone: z.string().nullable(),
  contactName: z.string(),
  contactEmail: z.string(),
  companyName: z.string().nullable(),
  carrierCompany: z.object({ id: uuidSchema, name: z.string() }).nullable(),
  carrierNote: z.string().nullable(),
  arrivedLate: z.boolean(),
  checkedInAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  checkInCode: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AppointmentResponse = z.infer<typeof appointmentResponseSchema>;

export const APPOINTMENT_SORT_FIELDS = [
  'startAt',
  'createdAt',
  'referenceNumber',
  'status',
  'vehicleCount',
] as const;

/** Lista wartości w query: `status=A&status=B` albo `status=A,B`. */
function csvArray<T extends z.ZodType>(item: T) {
  return z.preprocess((value) => {
    if (value === undefined || value === '') return undefined;
    const list = Array.isArray(value) ? value : [value];
    return list.flatMap((v) => String(v).split(',')).filter((v) => v.length > 0);
  }, z.array(item).optional());
}

/** `GET /appointments` – filtry, sortowanie, paginacja. */
export const appointmentListQuerySchema = paginationQuerySchema
  .extend({
    status: csvArray(appointmentStatusSchema),
    type: appointmentTypeSchema.optional(),
    carrierCompanyId: uuidSchema.optional(),
    /** Dzień startu (w strefie placu), włącznie. */
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    /** Wyszukiwarka: nr ref., rejestracja, VIN, nr dokumentu, firma. */
    q: z.string().trim().max(100).optional(),
    sort: z.enum(APPOINTMENT_SORT_FIELDS).default('startAt'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .refine((q) => !q.from || !q.to || q.to >= q.from, {
    path: ['to'],
    message: 'Data „do” nie może być przed „od”.',
  });
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;

export const appointmentListResponseSchema = paginatedSchema(appointmentResponseSchema);
export type AppointmentListResponse = z.infer<typeof appointmentListResponseSchema>;

/**
 * `PATCH /appointments/:id` (personel): edycja i przełożenie.
 * `null` czyści pole opcjonalne. Reguły VIN sprawdza serwer na stanie po zmianie.
 */
export const updateAppointmentRequestSchema = z
  .object({
    startAt: isoDateTimeSchema.optional(),
    vehicleCount: vehicleCountSchema.optional(),
    documentNumber: requiredText(50, 'Numer dokumentu').optional(),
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
export type UpdateAppointmentRequest = z.infer<typeof updateAppointmentRequestSchema>;

/**
 * `PATCH /public/appointments/manage/:token` (gość przez link z maila): uzupełnienie VIN-ów i danych
 * kierowcy (do przyjazdu) oraz przełożenie (do `cancellationCutoffHours` przed startem).
 * Przełożenie potwierdzonej awizacji wraca do weryfikacji dyspozytora.
 */
export const guestUpdateAppointmentRequestSchema = z
  .object({
    startAt: isoDateTimeSchema.optional(),
    vehicleCount: vehicleCountSchema.optional(),
    vins: vinListSchema.optional(),
    truckPlate: plateSchema.optional(),
    trailerPlate: plateSchema.nullable().optional(),
    driverName: requiredText(100, 'Imię i nazwisko kierowcy').nullable().optional(),
    driverPhone: phoneSchema.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: 'Brak zmian do zapisania.',
  });
export type GuestUpdateAppointmentRequest = z.infer<typeof guestUpdateAppointmentRequestSchema>;

/** Widok awizacji przez link zarządzania – tylko dane tej awizacji, z uprawnieniami gościa. */
export const manageAppointmentResponseSchema = z.object({
  referenceNumber: z.string(),
  status: appointmentStatusSchema,
  type: appointmentTypeSchema,
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  vehicleCount: z.number().int(),
  documentNumber: z.string(),
  vins: z.array(z.string()),
  truckPlate: z.string(),
  trailerPlate: z.string().nullable(),
  driverName: z.string().nullable(),
  driverPhone: z.string().nullable(),
  contactName: z.string(),
  companyName: z.string().nullable(),
  carrierNote: z.string().nullable(),
  /** Kod wjazdu (QR) – tylko dla awizacji potwierdzonej. */
  checkInCode: z.string().nullable(),
  yard: z.object({
    id: uuidSchema,
    name: z.string(),
    address: z.string(),
    timezone: z.string(),
    maxVehiclesPerAppointment: z.number().int(),
  }),
  permissions: z.object({
    /** VIN-y, kierowca, rejestracje – do przyjazdu. */
    canEditDetails: z.boolean(),
    canReschedule: z.boolean(),
    canCancel: z.boolean(),
  }),
  /** Do kiedy można przełożyć lub anulować awizację samodzielnie. */
  changeCutoffAt: z.iso.datetime(),
});
export type ManageAppointmentResponse = z.infer<typeof manageAppointmentResponseSchema>;

/**
 * `POST /appointments/:id/remove-vehicle` – laweta nie zabrała jednego auta (backlog B1).
 * `vin` wymagany, gdy awizacja ma VIN-y wszystkich aut (np. odbiór); bez VIN-u – auto bez numeru.
 */
export const removeVehicleRequestSchema = z.object({
  vin: vinSchema.optional(),
  reason: requiredText(500, 'Powód'),
});
export type RemoveVehicleRequest = z.infer<typeof removeVehicleRequestSchema>;

/** Odrzucenie / anulowanie przez personel – powód obowiązkowy. */
export const reasonRequestSchema = z.object({ reason: requiredText(500, 'Powód') });
export type ReasonRequest = z.infer<typeof reasonRequestSchema>;

export const optionalReasonRequestSchema = z.object({ reason: optionalText(500, 'Powód') });
export type OptionalReasonRequest = z.infer<typeof optionalReasonRequestSchema>;

export const createNoteRequestSchema = z.object({ body: requiredText(2000, 'Treść notatki') });
export type CreateNoteRequest = z.infer<typeof createNoteRequestSchema>;

export const appointmentNoteResponseSchema = z.object({
  id: uuidSchema,
  body: z.string(),
  createdAt: z.iso.datetime(),
  author: personRefSchema,
});
export type AppointmentNoteResponse = z.infer<typeof appointmentNoteResponseSchema>;

export const appointmentEventResponseSchema = z.object({
  id: uuidSchema,
  action: z.enum(AppointmentAction),
  actorType: z.enum(ActorType),
  actor: personRefSchema.nullable(),
  fromStatus: appointmentStatusSchema.nullable(),
  toStatus: appointmentStatusSchema.nullable(),
  reason: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});
export type AppointmentEventResponse = z.infer<typeof appointmentEventResponseSchema>;

/** `GET /appointments/calendar?from&to` – lekka lista do kalendarza personelu (bez paginacji). */
export const appointmentCalendarQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    /** Domyślnie bez odrzuconych i anulowanych (nie zajmują placu). */
    includeInactive: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })
  .refine((q) => q.to >= q.from, { path: ['to'], message: 'Data „do” nie może być przed „od”.' })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 < 62, {
    path: ['to'],
    message: 'Zakres może mieć najwyżej 62 dni.',
  });
export type AppointmentCalendarQuery = z.infer<typeof appointmentCalendarQuerySchema>;

export const appointmentCalendarItemSchema = z.object({
  id: uuidSchema,
  referenceNumber: z.string(),
  type: appointmentTypeSchema,
  status: appointmentStatusSchema,
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  vehicleCount: z.number().int(),
  truckPlate: z.string(),
  /** Nazwa firmy: przewoźnik z kontem albo nazwa podana przez gościa. */
  company: z.string().nullable(),
});
export type AppointmentCalendarItem = z.infer<typeof appointmentCalendarItemSchema>;
export const appointmentCalendarResponseSchema = z.array(appointmentCalendarItemSchema);

/** `GET /carriers` – firmy przewozowe do filtrów (personel). */
export const carrierListItemSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});
export type CarrierListItem = z.infer<typeof carrierListItemSchema>;
export const carrierListResponseSchema = z.array(carrierListItemSchema);
