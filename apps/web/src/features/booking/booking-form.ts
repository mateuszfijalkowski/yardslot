import {
  type AppointmentType,
  type CreateGuestAppointmentRequest,
  createGuestAppointmentRequestSchema,
  splitVinText,
} from '@yardslot/shared';
import type { FieldErrors, Resolver } from 'react-hook-form';
import { pl } from '../../i18n/pl';

/** Wartości formularza rezerwacji (VIN-y jako tekst – po jednym w linii). */
export interface BookingFormValues {
  type: AppointmentType;
  vehicleCount: number;
  date: string;
  startAt: string;
  truckPlate: string;
  trailerPlate: string;
  driverName: string;
  driverPhone: string;
  documentNumber: string;
  vinText: string;
  contactName: string;
  contactEmail: string;
  companyName: string;
  carrierNote: string;
  /** Honeypot – ukryte pole; wypełnione = bot. */
  website: string;
}

export type BookingField = keyof BookingFormValues;

/** Pola walidowane na każdym kroku (ostatni krok = podsumowanie, walidacja całości). */
export const STEP_FIELDS: readonly (readonly BookingField[])[] = [
  ['type', 'vehicleCount', 'startAt'],
  ['truckPlate', 'trailerPlate', 'driverName', 'driverPhone'],
  ['documentNumber', 'vinText'],
  ['contactName', 'contactEmail', 'companyName', 'carrierNote'],
  [],
];

export function stepOfField(field: string): number {
  const index = STEP_FIELDS.findIndex((fields) => fields.includes(field as BookingField));
  return index === -1 ? STEP_FIELDS.length - 1 : index;
}

/** Formularz → żądanie API (normalizację rejestracji, e-maila i VIN-ów robi wspólny schemat). */
export function toRequest(v: BookingFormValues): CreateGuestAppointmentRequest {
  return {
    type: v.type,
    startAt: v.startAt,
    vehicleCount: v.vehicleCount,
    documentNumber: v.documentNumber,
    vins: splitVinText(v.vinText),
    truckPlate: v.truckPlate,
    trailerPlate: v.trailerPlate,
    driverName: v.driverName,
    driverPhone: v.driverPhone,
    contactName: v.contactName,
    contactEmail: v.contactEmail,
    companyName: v.companyName,
    carrierNote: v.carrierNote,
    ...(v.website && { website: v.website }),
  };
}

/** Ścieżka błędu z API/zod → pole formularza (`vins.3` → `vinText`). */
export function fieldForPath(path: string): BookingField | null {
  const head = path.split('.')[0] ?? '';
  if (head === 'vins') return 'vinText';
  if (head in EMPTY_VALUES) return head as BookingField;
  return null;
}

export const EMPTY_VALUES: BookingFormValues = {
  type: 'DELIVERY',
  vehicleCount: 1,
  date: '',
  startAt: '',
  truckPlate: '',
  trailerPlate: '',
  driverName: '',
  driverPhone: '',
  documentNumber: '',
  vinText: '',
  contactName: '',
  contactEmail: '',
  companyName: '',
  carrierNote: '',
  website: '',
};

/**
 * Resolver react-hook-form oparty o wspólny schemat API – te same reguły w formularzu i na
 * serwerze (PICKUP: liczba VIN-ów = liczba aut, format VIN, rejestracje, e-mail…).
 */
export const bookingResolver: Resolver<BookingFormValues> = (values) => {
  const parsed = createGuestAppointmentRequestSchema.safeParse(toRequest(values));
  if (parsed.success) return { values, errors: {} };
  const errors: FieldErrors<BookingFormValues> = {};
  for (const issue of parsed.error.issues) {
    const field = fieldForPath(issue.path.map(String).join('.'));
    if (!field || errors[field]) continue;
    const message = field === 'startAt' ? pl.booking.missingSlot : issue.message;
    errors[field] = { type: issue.code, message };
  }
  return { values: {}, errors };
};
