import { type AppointmentType, OccupancyLevel, type PublicYardResponse } from '@yardslot/shared';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAvailability, usePublicYard, useSlots, useSlotsForDays } from '../../api/queries';
import {
  type BusinessHoursDay,
  type CalendarItem,
  type CalendarRange,
  type CalendarView,
  YardCalendar,
} from '../../components/calendar/YardCalendar';
import { PageHeader } from '../../components/layout/PageHeader';
import { OccupancyBadge } from '../../components/ui/Badge';
import { SegmentedControl } from '../../components/ui/Choice';
import { Alert, Card, Skeleton } from '../../components/ui/Feedback';
import { PHONE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { pl } from '../../i18n/pl';
import { addLocalDays, formatDateLong, todayLocal } from '../../lib/time';
import styles from './PublicCalendarPage.module.scss';
import { SlotList } from './SlotList';
import { VehicleCountStepper } from './VehicleCountStepper';

const t = pl.publicCalendar;

/** Godziny pracy placu w formacie FullCalendar (dni tygodnia 0 = niedziela). */
function toBusinessHours(yard: PublicYardResponse): BusinessHoursDay[] {
  return yard.operatingHours
    .filter((d) => !d.isClosed && d.opensAt && d.closesAt)
    .map((d) => ({ daysOfWeek: [d.weekday % 7], startTime: d.opensAt!, endTime: d.closesAt! }));
}

function hoursBounds(yard: PublicYardResponse): { min: string; max: string } {
  const open = yard.operatingHours.filter((d) => !d.isClosed);
  if (open.length === 0) return { min: '06:00', max: '22:00' };
  const min = open.map((d) => d.opensAt!).sort()[0]!;
  const max = open
    .map((d) => d.closesAt!)
    .sort()
    .at(-1)!;
  return { min, max };
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 8; d = addLocalDays(d, 1)) days.push(d);
  return days;
}

/**
 * Strona główna: publiczny kalendarz dostępności (bez danych osobowych innych rezerwacji).
 * Widoki: miesiąc (poziomy zajętości dni), tydzień i dzień (wolne godziny startu) – wybór godziny
 * prowadzi do formularza rezerwacji. Na telefonie domyślnie widok dnia.
 */
export function PublicCalendarPage() {
  const navigate = useNavigate();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [params, setParams] = useSearchParams();
  const yard = usePublicYard();

  const type: AppointmentType = params.get('typ') === 'PICKUP' ? 'PICKUP' : 'DELIVERY';
  const maxVehicles = yard.data?.maxVehiclesPerAppointment ?? 10;
  const vehicleCount = Math.min(Math.max(Number(params.get('auta')) || 1, 1), maxVehicles);
  const selectedDate = params.get('dzien');

  const [view, setView] = useState<CalendarView>(isPhone ? 'day' : 'month');
  const [range, setRange] = useState<CalendarRange | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const monthActive = range !== null && range.view === 'month';
  const availability = useAvailability(
    range?.from ?? '',
    range?.to ?? '',
    vehicleCount,
    monthActive,
  );
  const gridDays = range && range.view !== 'month' ? eachDay(range.from, range.to) : [];
  const daySlots = useSlotsForDays(gridDays, vehicleCount);
  const selectedSlots = useSlots(selectedDate, vehicleCount);

  const tz = yard.data?.timezone;
  // Pierwszy dzień z wolnymi terminami (14 dni) – od niego startuje kalendarz i lista godzin,
  // żeby wieczorem lub w niedzielę nie otwierać pustego dnia.
  const todayKey = todayLocal(tz);
  const upcoming = useAvailability(todayKey, addLocalDays(todayKey, 13), vehicleCount);
  const firstFreeDay = upcoming.data?.days.find((d) => d.freeSlotCount > 0)?.date;
  useEffect(() => {
    if (!selectedDate && firstFreeDay) update({ dzien: firstFreeDay });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko pierwsze ustalenie dnia
  }, [firstFreeDay]);
  const granularity = yard.data?.slotGranularityMinutes ?? 15;

  // Dni minione bez etykiety (zamiast mylącego „Zamknięte”) – nie da się ich zarezerwować.
  const dayLevels = useMemo(
    () =>
      Object.fromEntries(
        (availability.data?.days ?? [])
          .filter((d) => d.date >= todayKey)
          .map((d) => [d.date, d.level]),
      ),
    [availability.data, todayKey],
  );

  const items: CalendarItem[] = daySlots.flatMap((q) =>
    (q.data?.slots ?? []).map((slot) => ({
      id: slot.startAt,
      title: t.freeSlotEvent,
      start: slot.startAt,
      end: new Date(Date.parse(slot.startAt) + granularity * 60_000).toISOString(),
      tone: 'success' as const,
    })),
  );

  const book = (startAt: string) => {
    const query = new URLSearchParams({ start: startAt, typ: type, auta: String(vehicleCount) });
    void navigate(`/rezerwacja?${query.toString()}`);
  };

  const handleRange = (next: CalendarRange) => {
    setRange(next);
    if (next.view === 'day') update({ dzien: next.from });
  };

  const duration = availability.data?.durationMinutes ?? selectedSlots.data?.durationMinutes;

  return (
    <div className={styles.page}>
      <PageHeader title={t.title} description={t.intro} />

      {yard.isError && <Alert tone="danger" title={pl.errors.loadFailed} role="alert" />}

      <div className={styles.controls}>
        <SegmentedControl
          legend={t.type}
          hideLegend={false}
          value={type}
          onChange={(value) => update({ typ: value })}
          options={[
            { value: 'DELIVERY', label: pl.appointmentType.DELIVERY, icon: 'delivery' },
            { value: 'PICKUP', label: pl.appointmentType.PICKUP, icon: 'pickup' },
          ]}
        />
        <VehicleCountStepper
          value={vehicleCount}
          max={maxVehicles}
          onChange={(value) => update({ auta: String(value) })}
        />
        {duration !== undefined && <p className={styles.duration}>{t.handlingTime(duration)}</p>}
      </div>

      <div className={styles.layout}>
        <div className={styles.calendarCol}>
          {yard.data && !upcoming.isPending ? (
            <YardCalendar
              initialDate={selectedDate ?? firstFreeDay ?? todayKey}
              label={pl.nav.home}
              view={view}
              onViewChange={setView}
              views={['day', 'week', 'month']}
              items={items}
              dayLevels={monthActive ? dayLevels : undefined}
              selectedDate={selectedDate}
              onDateClick={(date) => update({ dzien: date })}
              onItemClick={book}
              onRangeChange={handleRange}
              businessHours={toBusinessHours(yard.data)}
              slotMinTime={hoursBounds(yard.data).min}
              slotMaxTime={hoursBounds(yard.data).max}
              timeZone={yard.data.timezone}
            />
          ) : (
            <Skeleton height="480px" />
          )}
        </div>

        <aside className={styles.side}>
          <Card title={t.freeSlots} headingLevel={2}>
            {selectedDate ? (
              <>
                <p className={styles.sideDate}>{formatDateLong(selectedDate)}</p>
                <SlotList query={selectedSlots} timezone={tz} onPick={book} />
              </>
            ) : (
              <p className={styles.muted}>{t.pickDay}</p>
            )}
          </Card>

          <Card title={t.legend} headingLevel={2}>
            <ul className={styles.legend}>
              {Object.values(OccupancyLevel).map((level) => (
                <li key={level}>
                  <OccupancyBadge level={level} />
                  <span className={styles.muted}>{pl.occupancyHint[level]}</span>
                </li>
              ))}
            </ul>
          </Card>

          {yard.data && (
            <Card title={t.hours} headingLevel={2}>
              <p className={styles.yardName}>{yard.data.name}</p>
              <p className={styles.muted}>{yard.data.address}</p>
              <dl className={styles.hours}>
                {yard.data.operatingHours.map((d) => (
                  <div key={d.weekday}>
                    <dt>{t.weekdaysShort[d.weekday - 1]}</dt>
                    <dd>{d.isClosed ? t.closedDay : `${d.opensAt}–${d.closesAt}`}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
