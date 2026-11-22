import FullCalendar, { type EventInput, useCalendarController } from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import plLocale from '@fullcalendar/react/locales/pl';
import classicTheme from '@fullcalendar/react/themes/classic';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import type { OccupancyLevel } from '@yardslot/shared';
import { useState } from 'react';
import type { Tone } from '../../domain/status-ui';
import { PHONE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { pl } from '../../i18n/pl';
import { formatDateLong, formatTime, localDate } from '../../lib/time';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import { OccupancyBadge } from '../ui/Badge';
import { Button, IconButton } from '../ui/Button';
import { SegmentedControl } from '../ui/Choice';
import { cx } from '../ui/cx';
import { Modal } from '../ui/Dialog';
import styles from './YardCalendar.module.scss';

export type CalendarView = 'day' | 'week' | 'month' | 'list';

/** Widoki FullCalendar (wyłącznie pluginy MIT – ADR 0007). */
const FC_VIEW: Record<CalendarView, string> = {
  day: 'timeGridDay',
  week: 'timeGridWeek',
  month: 'dayGridMonth',
  list: 'listWeek',
};
const FROM_FC: Record<string, CalendarView> = {
  timeGridDay: 'day',
  timeGridWeek: 'week',
  dayGridMonth: 'month',
  listWeek: 'list',
};

const VIEW_ICONS = {
  day: 'viewDay',
  week: 'viewWeek',
  month: 'viewMonth',
  list: 'viewList',
} as const;

export interface CalendarItem {
  id: string;
  title: string;
  start: string;
  end: string;
  tone: Tone;
  /** Ikona statusu z etykietą dla czytników ekranu (status nie tylko kolorem). */
  icon?: IconName;
  iconLabel?: string;
  /** Mono dla rejestracji. */
  monoTitle?: boolean;
  /** Druga linia (np. liczba aut, firma) – pokazywana, gdy zdarzenie ma miejsce. */
  subtitle?: string;
  /**
   * Wariant wyglądu: `cancelled` – przekreślenie i paski (nie tylko kolor), `past` – wyciszone,
   * `availability` – szerokie pasmo wolnego czasu (kalendarz dostępności).
   */
  variant?: 'cancelled' | 'past' | 'availability';
  editable?: boolean;
}

export interface CalendarRange {
  /** Pierwszy widoczny dzień (YYYY-MM-DD, strefa placu). */
  from: string;
  /** Ostatni widoczny dzień (włącznie). */
  to: string;
  view: CalendarView;
}

export interface BusinessHoursDay {
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
}

export interface YardCalendarProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  views?: readonly CalendarView[];
  items?: readonly CalendarItem[];
  /** Poziom zajętości dni (widok miesiąca) – kolor + ikona + etykieta w komórce dnia. */
  dayLevels?: Readonly<Record<string, OccupancyLevel>>;
  /** Zaznaczony dzień (np. lista wolnych godzin obok kalendarza). */
  selectedDate?: string | null;
  onDateClick?: (date: string) => void;
  onItemClick?: (id: string) => void;
  /** Przeciągnięcie zdarzenia – `revert()` cofa zmianę, gdy serwer odrzuci nowy termin. */
  onItemDrop?: (id: string, newStartIso: string, revert: () => void) => void;
  onRangeChange?: (range: CalendarRange) => void;
  businessHours?: BusinessHoursDay[];
  slotMinTime?: string;
  slotMaxTime?: string;
  timeZone?: string;
  /** Wypełnia wysokość rodzica (widok „na jeden ekran”; siatka przewija się w środku). */
  fillHeight?: boolean;
  /** Dzień, od którego kalendarz startuje (domyślnie dziś). */
  initialDate?: string;
  /** Nazwa dla czytników ekranu (np. „Kalendarz dostępności”). */
  label: string;
}

/**
 * Kalendarz placu na FullCalendar 7 z własnym, kompaktowym paskiem narzędzi (ten sam na telefonie
 * i desktopie) i kolorami z tokenów Sygnału. „+X więcej” w widoku miesiąca otwiera okno z pełną
 * listą zdarzeń dnia (domyślny dymek FullCalendar był za mały i nieczytelny).
 */
export function YardCalendar({
  view,
  onViewChange,
  views = ['day', 'week', 'month', 'list'],
  items = [],
  dayLevels,
  selectedDate,
  onDateClick,
  onItemClick,
  onItemDrop,
  onRangeChange,
  businessHours,
  slotMinTime = '06:00',
  slotMaxTime = '22:00',
  timeZone = 'Europe/Warsaw',
  fillHeight = false,
  initialDate,
  label,
}: YardCalendarProps) {
  const controller = useCalendarController();
  // Telefon: kolumny miesiąca są za wąskie na bloki zdarzeń – w komórce sam licznik (otwiera okno).
  const isPhone = useMediaQuery(PHONE_QUERY);
  /** Dzień, którego wszystkie zdarzenia pokazuje okno „+X więcej” (YYYY-MM-DD). */
  const [moreDate, setMoreDate] = useState<string | null>(null);
  const moreItems = moreDate
    ? items
        .filter((item) => localDate(item.start, timeZone) === moreDate)
        .sort((a, b) => a.start.localeCompare(b.start))
    : [];

  const openDayView = (date: string) => {
    setMoreDate(null);
    controller.gotoDate(date);
    controller.changeView(FC_VIEW.day);
    onViewChange('day');
  };

  const events: EventInput[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    start: item.start,
    end: item.end,
    editable: item.editable ?? false,
    extendedProps: { item },
  }));

  const changeView = (next: CalendarView) => {
    controller.changeView(FC_VIEW[next]);
    onViewChange(next);
  };

  return (
    <section className={cx(styles.calendar, fillHeight && styles.fill)} aria-label={label}>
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
        <h2 className={styles.title} aria-live="polite">
          {controller.view?.title}
        </h2>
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
        {...(initialDate && { initialDate })}
        headerToolbar={false}
        height={fillHeight ? '100%' : 'auto'}
        firstDay={1}
        nowIndicator
        allDaySlot={false}
        slotMinTime={slotMinTime}
        slotMaxTime={slotMaxTime}
        slotDuration="00:30:00"
        // Wyższe rzędy: półgodzinna awizacja mieści dwie linie (rejestracja + godzina, liczba aut).
        slotMinHeight={40}
        // W trybie „na jeden ekran” rzędy mają stałą wysokość, a siatka przewija się w środku.
        expandRows={!fillHeight}
        // Zdarzenia równoległe obok siebie (nie nachodzą na siebie) – czytelniej przy kilku lawetach naraz.
        slotEventOverlap={false}
        dayMaxEvents={isPhone ? 0 : 3}
        moreLinkContent={(info) =>
          isPhone ? <span className={styles.dayCount}>{info.num}</span> : info.longText
        }
        moreLinkHint={(num) => pl.calendarView.moreHint(num)}
        moreLinkClick={(info) => {
          setMoreDate(localDate(info.date, timeZone));
        }}
        // Zdarzenia zawsze jako bloki w kolorze statusu (bez kropek widoku miesiąca).
        eventDisplay="block"
        // Tylko godzina startu – więcej miejsca na rejestrację w wąskich kolumnach tygodnia.
        displayEventEnd={false}
        eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        slotHeaderFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        views={{
          timeGridWeek: { titleFormat: { day: 'numeric', month: 'short', year: 'numeric' } },
          timeGridDay: {
            titleFormat: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
          },
          listWeek: { titleFormat: { day: 'numeric', month: 'short', year: 'numeric' } },
        }}
        {...(businessHours && { businessHours })}
        events={events}
        eventDurationEditable={false}
        // FullCalendar 7 (Temporal) podaje prawdziwe momenty – dzień placu liczymy w jego strefie.
        datesSet={(info) => {
          const end = new Date(info.end.getTime() - 1);
          onRangeChange?.({
            from: localDate(info.start, timeZone),
            to: localDate(end, timeZone),
            view: FROM_FC[info.view.type] ?? view,
          });
        }}
        eventClass={(info) => {
          const item = info.event.extendedProps['item'] as CalendarItem | undefined;
          return cx(
            styles.event,
            item && styles[item.tone],
            item?.variant && styles[item.variant],
            onItemClick && styles.clickable,
            // Siatka miesiąca: wysokość bloku z treści (w widoku dnia/tygodnia – z czasu trwania).
            info.view.type.startsWith('dayGrid') && styles.dayGridEvent,
          );
        }}
        eventContent={(info) => {
          const item = info.event.extendedProps['item'] as CalendarItem | undefined;
          return (
            <span
              className={styles.eventInner}
              // Pełny opis w dymku – przydaje się, gdy wąski blok pokazuje samą rejestrację.
              title={[info.event.title, info.timeText, item?.subtitle, item?.iconLabel]
                .filter(Boolean)
                .join(' · ')}
            >
              <span className={styles.eventLine}>
                {item?.icon && <Icon name={item.icon} size={16} label={item.iconLabel} />}
                <span className={cx(styles.eventTitle, item?.monoTitle && styles.mono)}>
                  {info.event.title}
                </span>
              </span>
              {(info.timeText || item?.subtitle) && (
                <span className={styles.eventMeta}>
                  {/* Pasmo dostępności ma zakres godzin w opisie – bez powtarzania godziny startu. */}
                  {info.timeText && item?.variant !== 'availability' && (
                    <span className={styles.eventTime}>{info.timeText}</span>
                  )}
                  {item?.subtitle && <span className={styles.eventSubtitle}>{item.subtitle}</span>}
                </span>
              )}
            </span>
          );
        }}
        dayCellClass={(info) =>
          cx(selectedDate && localDate(info.date, timeZone) === selectedDate && styles.selectedDay)
        }
        dayCellTopContent={(info) => {
          const level = dayLevels?.[localDate(info.date, timeZone)];
          return (
            <span className={styles.dayTop}>
              <span>{info.dayNumberText}</span>
              {level && !info.isOther && (
                <OccupancyBadge level={level} className={styles.dayBadge} />
              )}
            </span>
          );
        }}
        {...(onDateClick && { dateClick: (info) => onDateClick(info.dateStr.slice(0, 10)) })}
        {...(onItemClick && { eventClick: (info) => onItemClick(info.event.id) })}
        {...(onItemDrop && {
          eventDrop: (info) => onItemDrop(info.event.id, info.event.startStr, info.revert),
        })}
      />

      <Modal
        open={moreDate !== null}
        onClose={() => setMoreDate(null)}
        title={moreDate ? formatDateLong(moreDate) : ''}
        description={pl.calendarView.dayEvents(moreItems.length)}
        footer={
          <>
            <Button onClick={() => setMoreDate(null)}>{pl.ui.close}</Button>
            {views.includes('day') && moreDate && (
              <Button variant="primary" iconStart="viewDay" onClick={() => openDayView(moreDate)}>
                {pl.calendarView.openDay}
              </Button>
            )}
          </>
        }
      >
        <ul className={styles.moreList}>
          {moreItems.map((item) => {
            const content = (
              <>
                <span className={styles.moreTime}>{formatTime(item.start, timeZone)}</span>
                <span className={styles.moreText}>
                  <span className={cx(styles.eventTitle, item.monoTitle && styles.mono)}>
                    {item.title}
                  </span>
                  {item.subtitle && <span className={styles.moreSubtitle}>{item.subtitle}</span>}
                </span>
                {item.icon && (
                  <span className={styles.moreStatus}>
                    <Icon name={item.icon} size={16} />
                    {item.iconLabel}
                  </span>
                )}
              </>
            );
            const className = cx(
              styles.moreItem,
              styles[item.tone],
              item.variant && styles[item.variant],
            );
            return (
              <li key={item.id}>
                {onItemClick ? (
                  <button
                    type="button"
                    className={className}
                    onClick={() => {
                      setMoreDate(null);
                      onItemClick(item.id);
                    }}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={className}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </Modal>
    </section>
  );
}
