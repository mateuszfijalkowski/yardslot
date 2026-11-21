/**
 * Enumy domenowe współdzielone przez API i front-end.
 * Wartości są w języku angielskim (kod, baza, API); etykiety PL trzyma front w `i18n/pl.ts`.
 *
 * Używamy obiektów `as const` zamiast `enum` z TS: działają z `isolatedModules`,
 * dają typy literałowe i łatwo przechodzą do `z.enum()`.
 */

export const AppointmentType = {
  DELIVERY: 'DELIVERY',
  PICKUP: 'PICKUP',
} as const;
export type AppointmentType = (typeof AppointmentType)[keyof typeof AppointmentType];

export const AppointmentStatus = {
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  COMPLETED: 'COMPLETED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type AppointmentStatus = (typeof AppointmentStatus)[keyof typeof AppointmentStatus];

/** Statusy, które zajmują pojemność placu (liczone do `maxConcurrentTrucks`). */
export const ACTIVE_APPOINTMENT_STATUSES = [
  AppointmentStatus.PENDING_VERIFICATION,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
] as const satisfies readonly AppointmentStatus[];

export const UserRole = {
  CARRIER: 'CARRIER',
  GATE: 'GATE',
  DISPATCHER: 'DISPATCHER',
  ADMIN: 'ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const CarrierCompanyStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;
export type CarrierCompanyStatus = (typeof CarrierCompanyStatus)[keyof typeof CarrierCompanyStatus];

/** Poziom zajętości dnia/terminu do kolorowania kalendarza. */
export const OccupancyLevel = {
  FREE: 'free',
  LIMITED: 'limited',
  FULL: 'full',
  CLOSED: 'closed',
} as const;
export type OccupancyLevel = (typeof OccupancyLevel)[keyof typeof OccupancyLevel];

/** Rodzaj zdarzenia w historii awizacji (`AppointmentEvent`). */
export const AppointmentAction = {
  CREATED: 'CREATED',
  UPDATED: 'UPDATED',
  RESCHEDULED: 'RESCHEDULED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  CHECKED_IN: 'CHECKED_IN',
  CHECKED_OUT: 'CHECKED_OUT',
  MARKED_NO_SHOW: 'MARKED_NO_SHOW',
  VEHICLE_REMOVED: 'VEHICLE_REMOVED',
} as const;
export type AppointmentAction = (typeof AppointmentAction)[keyof typeof AppointmentAction];

/** Kto wykonał akcję na awizacji. */
export const ActorType = { GUEST: 'GUEST', USER: 'USER', SYSTEM: 'SYSTEM' } as const;
export type ActorType = (typeof ActorType)[keyof typeof ActorType];
