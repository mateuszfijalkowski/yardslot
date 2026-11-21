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
import { OccupancyBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Choice';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import { PHONE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { pl } from '../../i18n/pl';
import { addLocalDays, formatDateLong, formatTime, localDate, todayLocal } from '../../lib/time';
import { mergeSlotsIntoRanges } from './availability-ranges';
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
 * Strona główna: publiczny kalendarz dostępności (bez danych osobowych innych rezerwacji),
 * na tablecie i desktopie mieszczący się na jednym ekranie. Widoki: miesiąc (poziomy zajętości dni),
 * tydzień i dzień (pasma wolnego czasu) – obok lista godzin startu prowadząca do rezerwacji.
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
  /** Pasmo kliknięte w widoku dnia/tygodnia – lista godzin pokazuje wtedy tylko jego starty. */
  const [band, setBand] = useState<{ from: string; to: string } | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const tz = yard.data?.timezone;
  const granularity = yard.data?.slotGranularityMinutes ?? 15;
  const todayKey = todayLocal(tz);

  // Pierwszy dzień z wolnymi terminami (14 dni) – od niego startuje kalendarz i lista godzin.
  const upcoming = useAvailability(todayKey, addLocalDays(todayKey, 13), vehicleCount);
  const firstFreeDay = upcoming.data?.days.find((d) => d.freeSlotCount > 0)?.date;
  useEffect(() => {
    if (!selectedDate && firstFreeDay) update({ dzien: firstFreeDay });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko pierwsze ustalenie dnia
  }, [firstFreeDay]);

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

  // Widok dnia/tygodnia: pasma wolnego czasu zamiast pojedynczych startów.
  const items: CalendarItem[] = daySlots.flatMap((q) =>
    mergeSlotsIntoRanges(q.data?.slots ?? [], granularity).map((r) => ({
      id: `${r.firstStart}|${r.lastStart}`,
      title: t.freeBand,
      subtitle: `${formatTime(r.firstStart, tz)}–${formatTime(r.lastStart, tz)} · ${t.startsCount(r.count)}`,
      start: r.firstStart,
      end: r.blockEnd,
      tone: 'success' as const,
      icon: 'check' as const,
      variant: 'availability' as const,
    })),
  );

  const book = (startAt: string) => {
    const query = new URLSearchParams({ start: startAt, typ: type, auta: String(vehicleCount) });
    void navigate(`/rezerwacja?${query.toString()}`);
  };

  const pickBand = (id: string) => {
    const [from, to] = id.split('|') as [string, string];
    setBand({ from, to });
    update({ dzien: localDate(from, tz) });
  };

  const handleRange = (next: CalendarRange) => {
    setRange(next);
    if (next.view === 'day') {
      setBand(null);
      update({ dzien: next.from });
    }
  };

  const duration = upcoming.data?.durationMinutes ?? selectedSlots.data?.durationMinutes;

  return (
    <div className={styles.page} data-fit-screen="">
      <header className={styles.head}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.intro}>{t.intro}</p>
        </div>
        <div className={styles.controls}>
          <SegmentedControl
            legend={t.type}
            value={type}
            onChange={(value) => update({ typ: value })}
            options={[
              { value: 'DELIVERY', label: pl.appointmentType.DELIVERY, icon: 'delivery' },
              { value: 'PICKUP', label: pl.appointmentType.PICKUP, icon: 'pickup' },
            ]}
          />
          <VehicleCountStepper
            inline
            value={vehicleCount}
            max={maxVehicles}
            onChange={(value) => {
              setBand(null);
              update({ auta: String(value) });
            }}
          />
          {duration !== undefined && <p className={styles.duration}>{t.handlingTime(duration)}</p>}
        </div>
      </header>

      {yard.isError && <Alert tone="danger" title={pl.errors.loadFailed} role="alert" />}

      <div className={styles.layout}>
        <div className={styles.calendarCol}>
          {yard.data && !upcoming.isPending ? (
            <YardCalendar
              label={pl.nav.home}
              fillHeight={!isPhone}
              initialDate={selectedDate ?? firstFreeDay ?? todayKey}
              view={view}
              onViewChange={setView}
              views={['day', 'week', 'month']}
              items={items}
              dayLevels={monthActive ? dayLevels : undefined}
              selectedDate={selectedDate}
              onDateClick={(date) => {
                setBand(null);
                update({ dzien: date });
              }}
              onItemClick={pickBand}
              onRangeChange={handleRange}
              businessHours={toBusinessHours(yard.data)}
              slotMinTime={hoursBounds(yard.data).min}
              slotMaxTime={hoursBounds(yard.data).max}
              timeZone={yard.data.timezone}
            />
          ) : (
            <Skeleton height="100%" />
          )}
        </div>

        <aside className={styles.side} aria-label={t.freeSlots}>
          <section className={styles.panel} aria-labelledby="free-slots-title">
            <h2 id="free-slots-title" className={styles.panelTitle}>
              {t.freeSlots}
            </h2>
            {selectedDate ? (
              <>
                <p className={styles.sideDate}>{formatDateLong(selectedDate)}</p>
                {band && (
                  <div className={styles.bandInfo}>
                    <span>{t.bandFilter(formatTime(band.from, tz), formatTime(band.to, tz))}</span>
                    <Button size="sm" variant="ghost" onClick={() => setBand(null)}>
                      {t.showAll}
                    </Button>
                  </div>
                )}
                <SlotList query={selectedSlots} timezone={tz} onPick={book} band={band} />
              </>
            ) : (
              <p className={styles.muted}>{t.pickDay}</p>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="legend-title">
            <h2 id="legend-title" className={styles.panelTitle}>
              {t.legend}
            </h2>
            <ul className={styles.legend}>
              {Object.values(OccupancyLevel).map((level) => (
                <li key={level}>
                  <OccupancyBadge level={level} />
                  <span className={styles.muted}>{pl.occupancyHint[level]}</span>
                </li>
              ))}
            </ul>
          </section>

          {yard.data && (
            <section className={styles.panel} aria-labelledby="hours-title">
              <h2 id="hours-title" className={styles.panelTitle}>
                {t.hours}
              </h2>
              <p className={styles.yardName}>{yard.data.name}</p>
              <dl className={styles.hours}>
                {yard.data.operatingHours.map((d) => (
                  <div key={d.weekday}>
                    <dt>{t.weekdaysShort[d.weekday - 1]}</dt>
                    <dd>{d.isClosed ? t.closedDay : `${d.opensAt}–${d.closesAt}`}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
