import type {
  AppointmentEventResponse,
  AppointmentNoteResponse,
  AppointmentResponse,
  ManageAppointmentResponse,
} from '@yardslot/shared';
import type {
  Appointment,
  AppointmentEvent,
  AppointmentNote,
  CarrierCompany,
  User,
  Yard,
} from '../../generated/prisma/client.js';

export type AppointmentWithCompany = Appointment & {
  carrierCompany: Pick<CarrierCompany, 'id' | 'name'> | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toAppointmentResponse(a: AppointmentWithCompany): AppointmentResponse {
  return {
    id: a.id,
    referenceNumber: a.referenceNumber,
    yardId: a.yardId,
    type: a.type,
    status: a.status,
    startAt: a.startAt.toISOString(),
    endAt: a.endAt.toISOString(),
    vehicleCount: a.vehicleCount,
    documentNumber: a.documentNumber,
    vins: a.vins,
    truckPlate: a.truckPlate,
    trailerPlate: a.trailerPlate,
    driverName: a.driverName,
    driverPhone: a.driverPhone,
    contactName: a.contactName,
    contactEmail: a.contactEmail,
    companyName: a.companyName,
    carrierCompany: a.carrierCompany
      ? { id: a.carrierCompany.id, name: a.carrierCompany.name }
      : null,
    carrierNote: a.carrierNote,
    arrivedLate: a.arrivedLate,
    checkedInAt: iso(a.checkedInAt),
    completedAt: iso(a.completedAt),
    cancelledAt: iso(a.cancelledAt),
    checkInCode: a.checkInCode,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

type PersonRef = Pick<User, 'id' | 'firstName' | 'lastName'>;

export function toNoteResponse(
  n: AppointmentNote & { author: PersonRef },
): AppointmentNoteResponse {
  return {
    id: n.id,
    body: n.body,
    createdAt: n.createdAt.toISOString(),
    author: { id: n.author.id, firstName: n.author.firstName, lastName: n.author.lastName },
  };
}

export function toEventResponse(
  e: AppointmentEvent & { actor: PersonRef | null },
): AppointmentEventResponse {
  return {
    id: e.id,
    action: e.action,
    actorType: e.actorType,
    actor: e.actor
      ? { id: e.actor.id, firstName: e.actor.firstName, lastName: e.actor.lastName }
      : null,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    reason: e.reason,
    metadata:
      e.metadata && typeof e.metadata === 'object' && !Array.isArray(e.metadata) ? e.metadata : {},
    createdAt: e.createdAt.toISOString(),
  };
}

export const PERSON_SELECT = { select: { id: true, firstName: true, lastName: true } } as const;
export const COMPANY_SELECT = { select: { id: true, name: true } } as const;

type AppointmentWithYard = Appointment & {
  yard: Pick<
    Yard,
    'id' | 'name' | 'address' | 'timezone' | 'maxVehiclesPerAppointment' | 'cancellationCutoffHours'
  >;
};

const OPEN_FOR_GUEST = new Set(['PENDING_VERIFICATION', 'CONFIRMED']);

/** Widok przez link zarządzania: tylko ta awizacja, bez danych technicznych i kontaktu e-mail. */
export function toManageResponse(a: AppointmentWithYard, now: Date): ManageAppointmentResponse {
  const cutoff = new Date(a.startAt.getTime() - a.yard.cancellationCutoffHours * 3_600_000);
  const open = OPEN_FOR_GUEST.has(a.status);
  const beforeCutoff = now <= cutoff;
  return {
    referenceNumber: a.referenceNumber,
    status: a.status,
    type: a.type,
    startAt: a.startAt.toISOString(),
    endAt: a.endAt.toISOString(),
    vehicleCount: a.vehicleCount,
    documentNumber: a.documentNumber,
    vins: a.vins,
    truckPlate: a.truckPlate,
    trailerPlate: a.trailerPlate,
    driverName: a.driverName,
    driverPhone: a.driverPhone,
    contactName: a.contactName,
    companyName: a.companyName,
    carrierNote: a.carrierNote,
    checkInCode: a.status === 'CONFIRMED' || a.status === 'CHECKED_IN' ? a.checkInCode : null,
    yard: {
      id: a.yard.id,
      name: a.yard.name,
      address: a.yard.address,
      timezone: a.yard.timezone,
      maxVehiclesPerAppointment: a.yard.maxVehiclesPerAppointment,
    },
    permissions: {
      canEditDetails: open,
      canReschedule: open && beforeCutoff,
      canCancel: open && beforeCutoff,
    },
    changeCutoffAt: cutoff.toISOString(),
  };
}
