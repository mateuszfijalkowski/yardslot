import FullCalendar, { type EventInput, useCalendarController } from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import plLocale from '@fullcalendar/react/locales/pl';
import classicTheme from '@fullcalendar/react/themes/classic';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import type { AppointmentStatus, OccupancyLevel } from '@yardslot/shared';
import { APPOINTMENT_STATUS_UI } from '../../domain/status-ui';
import { pl } from '../../i18n/pl';
import { Icon } from '../icons/Icon';
import { OccupancyBadge } from '../ui/Badge';
import { IconButton } from '../ui/Button';
import { SegmentedControl } from '../ui/Choice';
import { cx } from '../ui/cx';
import styles from './YardCalendar.module.scss';

export type CalendarView = 'day' | 'week' | 'month' | 'list';

/** Widoki FullCalendar (wyłącznie pluginy MIT – ADR 0007). */
const FC_VIEW: Record<CalendarView, string> = {
  day: 'timeGridDay',
  week: 'timeGridWeek',
  month: 'dayGridMonth',
  list: 'listWeek',
};

export interface CalendarAppointment {
  id: string;
  title: string;
  start: Date | string;
  end: Date | string;
  status: AppointmentStatus;
}

export interface YardCalendarProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  appointments?: readonly CalendarAppointment[];
  /** Poziom zajętości dni (widok miesiąca) – kolor + ikona + etykieta w komórce dnia. */
  dayLevels?: Readonly<Record<string, OccupancyLevel>>;
  /** Godziny widoczne w widokach dnia i tygodnia. */
  slotMinTime?: string;
  slotMaxTime?: string;
  initialDate?: Date | string;
  timeZone?: string;
  /** Widoki dostępne w przełączniku (domyślnie wszystkie). */
  views?: readonly CalendarView[];
  editable?: boolean;
  onAppointmentClick?: (id: string) => void;
}

const VIEW_ICONS = {
  day: 'viewDay',
  week: 'viewWeek',
  month: 'viewMonth',
  list: 'viewList',
} as const;

/**
 * Kalendarz placu na FullCalendar 7 z własnym, kompaktowym paskiem narzędzi (ten sam na telefonie
 * i desktopie) i kolorami z tokenów Sygnału. Status awizacji: ton koloru + ikona + tekst w zdarzeniu.
 */
export function YardCalendar({
  view,
  onViewChange,
  appointments = [],
  dayLevels,
  slotMinTime = '06:00',
  slotMaxTime = '22:00',
  initialDate,
  timeZone = 'Europe/Warsaw',
  views = ['day', 'week', 'month', 'list'],
  editable = false,
  onAppointmentClick,
}: YardCalendarProps) {
  const controller = useCalendarController();

  const events: EventInput[] = appointments.map((a) => ({
    id: a.id,
    title: a.title,
    start: a.start,
    end: a.end,
    extendedProps: { status: a.status },
  }));

  const changeView = (next: CalendarView) => {
    controller.changeView(FC_VIEW[next]);
    onViewChange(next);
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.toolbar}>
        <div className={styles.nav}>
          <IconButton
            icon="chevronLeft"
            variant="secondary"
            size="sm"
            label={pl.calendarView.previous}
            onClick={() => controller.prev()}
          />
          <button type="button" className={styles.today} onClick={() => controller.today()}>
            {pl.calendarView.today}
          </button>
          <IconButton
            icon="chevronRight"
            variant="secondary"
            size="sm"
            label={pl.calendarView.next}
            onClick={() => controller.next()}
          />
        </div>
        <h3 className={styles.title} aria-live="polite">
          {controller.view?.title}
        </h3>
        <SegmentedControl
          legend="Widok kalendarza"
          value={view}
          onChange={changeView}
          compactOnMobile
          options={views.map((v) => ({ value: v, label: pl.calendarView[v], icon: VIEW_ICONS[v] }))}
        />
      </div>

      <FullCalendar
        controller={controller}
        plugins={[classicTheme, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        locale={plLocale}
        timeZone={timeZone}
        initialView={FC_VIEW[view]}
        {...(initialDate !== undefined && { initialDate })}
        headerToolbar={false}
        height="auto"
        firstDay={1}
        nowIndicator
        allDaySlot={false}
        slotMinTime={slotMinTime}
        slotMaxTime={slotMaxTime}
        slotDuration="00:30:00"
        expandRows
        dayMaxEvents={3}
        // Zdarzenia zawsze jako bloki w kolorze statusu (bez kropek widoku miesiąca).
        eventDisplay="block"
        editable={editable}
        events={events}
        eventClass={(info) => {
          const status = info.event.extendedProps['status'] as AppointmentStatus | undefined;
          return cx(styles.event, status && styles[APPOINTMENT_STATUS_UI[status].tone]);
        }}
        eventContent={(info) => {
          const status = info.event.extendedProps['status'] as AppointmentStatus | undefined;
          const ui = status ? APPOINTMENT_STATUS_UI[status] : undefined;
          return (
            <span className={styles.eventInner}>
              {ui && <Icon name={ui.icon} size={14} label={ui.label} />}
              <span className={styles.eventTime}>{info.timeText}</span>
              <span className={styles.eventTitle}>{info.event.title}</span>
            </span>
          );
        }}
        dayCellTopContent={(info) => {
          const key = toLocalKey(info.date);
          const level = dayLevels?.[key];
          return (
            <span className={styles.dayTop}>
              <span>{info.dayNumberText}</span>
              {level && !info.isOther && (
                <OccupancyBadge level={level} className={styles.dayBadge} />
              )}
            </span>
          );
        }}
        eventClick={(info) => onAppointmentClick?.(info.event.id)}
      />
    </div>
  );
}

function toLocalKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
