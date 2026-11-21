import { useState } from 'react';
import { ApiError } from '../../api/client';
import {
  useAppointmentCalendar,
  useMe,
  usePublicYard,
  useUpdateAppointment,
} from '../../api/queries';
import {
  type CalendarItem,
  type CalendarRange,
  type CalendarView,
  YardCalendar,
} from '../../components/calendar/YardCalendar';
import { PageHeader } from '../../components/layout/PageHeader';
import { Checkbox } from '../../components/ui/Choice';
import { Alert } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/toast-context';
import { APPOINTMENT_STATUS_UI } from '../../domain/status-ui';
import { PHONE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { pl } from '../../i18n/pl';
import { useOpenAppointment } from './panel-state';
import styles from './Panel.module.scss';

const t = pl.dispatcher;
const EDITABLE = new Set(['PENDING_VERIFICATION', 'CONFIRMED']);

/**
 * Kalendarz placu dla personelu: dzień / tydzień / miesiąc / lista, kolory i ikony statusów.
 * Dyspozytor przekłada awizacje przeciągnięciem – dostępność sprawdza serwer (transakcja + blokada),
 * przy odmowie zdarzenie wraca na miejsce i pokazuje się powód.
 */
export function DispatcherCalendarPage() {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const { data: user } = useMe();
  const yard = usePublicYard();
  const toast = useToast();
  const { open } = useOpenAppointment();
  const update = useUpdateAppointment();
  const [view, setView] = useState<CalendarView>(isPhone ? 'day' : 'week');
  const [range, setRange] = useState<CalendarRange | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const canDrag = user?.role === 'DISPATCHER' || user?.role === 'ADMIN';

  const calendar = useAppointmentCalendar(range?.from ?? '', range?.to ?? '', showInactive);

  const items: CalendarItem[] = (calendar.data ?? []).map((appt) => {
    const ui = APPOINTMENT_STATUS_UI[appt.status];
    return {
      id: appt.id,
      title: `${appt.truckPlate} · ${pl.format.vehicles(appt.vehicleCount)}`,
      start: appt.startAt,
      end: appt.endAt,
      tone: ui.tone,
      icon: ui.icon,
      iconLabel: ui.label,
      monoTitle: true,
      editable: canDrag && EDITABLE.has(appt.status),
    };
  });

  const onDrop = (id: string, startAt: string, revert: () => void) => {
    update.mutate(
      { id, body: { startAt } },
      {
        onSuccess: (appt) =>
          toast.show({ title: t.rescheduled, description: appt.referenceNumber }),
        onError: (error) => {
          revert();
          toast.show({
            tone: 'danger',
            title: error.message,
            ...(error instanceof ApiError &&
              error.code === 'SLOT_UNAVAILABLE' && {
                description: pl.booking.conflictPick,
              }),
          });
        },
      },
    );
  };

  return (
    <>
      <PageHeader
        title={t.calendarTitle}
        description={canDrag ? t.dragHint : undefined}
        actions={
          <Checkbox
            label={t.showInactive}
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
          />
        }
      />
      {calendar.isError && <Alert tone="danger" role="alert" title={calendar.error.message} />}
      <div className={styles.surface}>
        <YardCalendar
          label={t.calendarTitle}
          view={view}
          onViewChange={setView}
          items={items}
          onRangeChange={setRange}
          onItemClick={open}
          {...(canDrag && { onItemDrop: onDrop })}
          {...(yard.data && { timeZone: yard.data.timezone })}
        />
      </div>
    </>
  );
}
