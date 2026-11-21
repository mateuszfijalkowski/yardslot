import type { AppointmentStatus, OccupancyLevel } from '@yardslot/shared';
import type { IconName } from '../components/icons/names';
import { pl } from '../i18n/pl';

/** Ton semantyczny – odpowiada grupie kolorów w tokens/sygnal.json. */
export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info' | 'inactive';

export interface StatusPresentation {
  tone: Tone;
  icon: IconName;
  label: string;
}

/**
 * Status zawsze jako trójka: kolor (ton) + ikona + etykieta tekstowa (WCAG 1.4.1 – informacja
 * nie może być przekazywana wyłącznie kolorem). Kompletność wymusza `Record<…>`.
 */
export const APPOINTMENT_STATUS_UI: Record<AppointmentStatus, StatusPresentation> = {
  PENDING_VERIFICATION: {
    tone: 'warning',
    icon: 'hourglass',
    label: pl.appointmentStatus.PENDING_VERIFICATION,
  },
  CONFIRMED: { tone: 'info', icon: 'checkCircle', label: pl.appointmentStatus.CONFIRMED },
  CHECKED_IN: { tone: 'success', icon: 'parking', label: pl.appointmentStatus.CHECKED_IN },
  COMPLETED: { tone: 'neutral', icon: 'flag', label: pl.appointmentStatus.COMPLETED },
  REJECTED: { tone: 'danger', icon: 'xCircle', label: pl.appointmentStatus.REJECTED },
  // Własny ton (fiolet) – anulowana nie zlewa się z zakończoną (szarą); w kalendarzu dodatkowo przekreślenie.
  CANCELLED: { tone: 'inactive', icon: 'ban', label: pl.appointmentStatus.CANCELLED },
  NO_SHOW: { tone: 'danger', icon: 'clockX', label: pl.appointmentStatus.NO_SHOW },
};

/** Poziomy zajętości – ikony jak w legendzie z propozycji E0B: ✓ ◐ ● ✕. */
export const OCCUPANCY_UI: Record<OccupancyLevel, StatusPresentation> = {
  free: { tone: 'success', icon: 'check', label: pl.occupancy.free },
  limited: { tone: 'warning', icon: 'halfCircle', label: pl.occupancy.limited },
  full: { tone: 'danger', icon: 'circleFull', label: pl.occupancy.full },
  closed: { tone: 'neutral', icon: 'close', label: pl.occupancy.closed },
};
