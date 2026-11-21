import { buildIcs } from '../../common/calendar/ics.js';
import { formatLocal, plural } from '../../common/format/pl-format.js';

interface IcsAppointment {
  id: string;
  referenceNumber: string;
  type: 'DELIVERY' | 'PICKUP';
  status: string;
  startAt: Date;
  endAt: Date;
  vehicleCount: number;
  checkInCode: string;
  icsSequence: number;
}

/**
 * Plik .ics awizacji (załącznik maila i „Dodaj do kalendarza”). Celowo bez linku zarządzania:
 * kalendarze bywają współdzielone i synchronizowane, a link daje dostęp do edycji awizacji.
 */
export function appointmentIcs(
  appointment: IcsAppointment,
  yard: { name: string; address: string; timezone: string },
  now: Date,
): string {
  const type = appointment.type === 'DELIVERY' ? 'dostawa' : 'odbiór';
  const vehicles = `${appointment.vehicleCount} ${plural(appointment.vehicleCount, ['auto', 'auta', 'aut'])}`;
  return buildIcs({
    uid: `${appointment.id}@yardslot`,
    sequence: appointment.icsSequence,
    start: appointment.startAt,
    end: appointment.endAt,
    stamp: now,
    summary: `Awizacja ${appointment.referenceNumber} – ${type}, ${vehicles}`,
    description: [
      `Plac: ${yard.name}`,
      `Kod wjazdu: ${appointment.checkInCode}`,
      `Godzina lokalna placu: ${formatLocal(appointment.startAt, yard.timezone)}`,
    ].join('\n'),
    location: `${yard.name}, ${yard.address}`,
    cancelled: appointment.status === 'CANCELLED',
  });
}
