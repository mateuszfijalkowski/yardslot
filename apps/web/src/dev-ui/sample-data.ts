import type { AppointmentStatus, AppointmentType, OccupancyLevel } from '@yardslot/shared';
import type { CalendarItem } from '../components/calendar/YardCalendar';
import { APPOINTMENT_STATUS_UI } from '../domain/status-ui';

/** Przykładowe (fikcyjne) dane do podglądu komponentów na /dev/ui. */
export interface SampleAppointment {
  id: string;
  referenceNumber: string;
  type: AppointmentType;
  status: AppointmentStatus;
  start: Date;
  end: Date;
  vehicleCount: number;
  truckPlate: string;
  company: string;
}

const COMPANIES = [
  'Przykładowy Transport',
  'Fikcyjne Lawety S.A.',
  'Testowa Spedycja',
  'Demo Auto-Przewóz',
  'Lawety Zmyślone',
];
const PLATES = ['WX1234A', 'PO5821K', 'KR77AB1', 'GD4410M', 'WR9035T', 'LU2207C', 'SZ6611P'];
const STATUSES: AppointmentStatus[] = [
  'CONFIRMED',
  'PENDING_VERIFICATION',
  'CHECKED_IN',
  'COMPLETED',
  'CONFIRMED',
  'CANCELLED',
  'NO_SHOW',
  'REJECTED',
];

function atLocal(dayOffset: number, hour: number, minute: number): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  return d;
}

export const SAMPLE_APPOINTMENTS: SampleAppointment[] = Array.from({ length: 24 }, (_, i) => {
  const dayOffset = (i % 7) - 2;
  const hour = 6 + ((i * 5) % 14);
  const minute = (i % 4) * 15;
  const vehicleCount = 1 + ((i * 3) % 9);
  const start = atLocal(dayOffset, hour, minute);
  return {
    id: `sample-${i}`,
    referenceNumber: `YS-2026-${String(120 + i).padStart(6, '0')}`,
    type: i % 3 === 0 ? 'PICKUP' : 'DELIVERY',
    status: STATUSES[i % STATUSES.length]!,
    start,
    end: new Date(start.getTime() + (20 + vehicleCount * 5) * 60_000),
    vehicleCount,
    truckPlate: PLATES[i % PLATES.length]!,
    company: COMPANIES[i % COMPANIES.length]!,
  };
});

export const SAMPLE_CALENDAR: CalendarItem[] = SAMPLE_APPOINTMENTS.map((a) => ({
  id: a.id,
  title: a.truckPlate,
  start: a.start.toISOString(),
  end: a.end.toISOString(),
  tone: APPOINTMENT_STATUS_UI[a.status].tone,
  icon: APPOINTMENT_STATUS_UI[a.status].icon,
  iconLabel: APPOINTMENT_STATUS_UI[a.status].label,
  monoTitle: true,
}));

/** Poziomy zajętości dni bieżącego miesiąca (klucz YYYY-MM-DD). */
export function sampleDayLevels(): Record<string, OccupancyLevel> {
  const levels: Record<string, OccupancyLevel> = {};
  const now = new Date();
  const cycle: OccupancyLevel[] = ['free', 'free', 'limited', 'free', 'full', 'limited', 'closed'];
  for (let day = 1; day <= 31; day++) {
    const d = new Date(now.getFullYear(), now.getMonth(), day);
    if (d.getMonth() !== now.getMonth()) break;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    levels[key] = d.getDay() === 0 ? 'closed' : cycle[day % cycle.length]!;
  }
  return levels;
}
