/**
 * Silnik dostępności placu – czyste funkcje, bez HTTP, Prismy i zegara systemowego
 * (`now` przychodzi w kontekście), dzięki czemu całość da się przetestować jednostkowo.
 *
 * Reguły. Start awizacji jest dostępny, gdy:
 *  1. liczba aut ≤ `maxVehiclesPerAppointment`,
 *  2. start ≥ teraz + `minLeadTimeHours` i dzień startu ≤ dziś + `bookingHorizonDays`,
 *  3. cały przedział `[start, start + czas)` mieści się w oknie pracy dnia,
 *  4. start leży na siatce `slotGranularityMinutes` liczonej od otwarcia,
 *  5. przedział nie nachodzi na żadną blokadę (`Closure`),
 *  6. w każdym momencie przedziału liczba aktywnych awizacji < `maxConcurrentTrucks`.
 *
 * Czas obsługi = `base + liczbaAut × perVehicle`, zaokrąglony w górę do siatki.
 * Siatkę przesuwamy w czasie rzeczywistym od otwarcia – w dniu zmiany czasu okno ma 15 albo 17 h
 * (dla 06:00–22:00) i tyle faktycznie trwa praca placu; przesunięcie o 60 min jest wielokrotnością
 * każdej dopuszczalnej siatki, więc godziny startu pozostają „okrągłe”.
 */
import { SlotUnavailableReason, type OccupancyLevel } from '@yardslot/shared';
import { addLocalDays, isoWeekday, localDateOf, localTimeToInstant } from './local-time.js';

const MINUTE = 60_000;

export interface Interval {
  start: Date;
  /** Koniec wyłączny (przedział półotwarty). */
  end: Date;
}

export interface EngineRules {
  timezone: string;
  maxConcurrentTrucks: number | null;
  baseHandlingMinutes: number;
  minutesPerVehicle: number | null;
  slotGranularityMinutes: number;
  maxVehiclesPerAppointment: number;
  bookingHorizonDays: number;
  minLeadTimeHours: number;
}

export interface EngineOperatingDay {
  weekday: number;
  isClosed: boolean;
  opensAtMinute: number | null;
  closesAtMinute: number | null;
}

export interface AvailabilityContext {
  rules: EngineRules;
  operatingHours: readonly EngineOperatingDay[];
  /** Blokady nachodzące na badany zakres. */
  closures: readonly Interval[];
  /** Aktywne awizacje (PENDING_VERIFICATION, CONFIRMED, CHECKED_IN) nachodzące na badany zakres. */
  appointments: readonly Interval[];
  now: Date;
}

export interface SlotCandidate extends Interval {
  /** Wolne miejsca w najciaśniejszym momencie przedziału; `null` = bez limitu. */
  remainingCapacity: number | null;
}

export type StartEvaluation =
  ({ ok: true } & SlotCandidate) | { ok: false; reason: SlotUnavailableReason; end: Date };

/** Czas obsługi w minutach, zaokrąglony w górę do siatki (min. jedna jednostka siatki). */
export function handlingMinutes(rules: EngineRules, vehicleCount: number): number {
  const raw = rules.baseHandlingMinutes + vehicleCount * (rules.minutesPerVehicle ?? 0);
  const g = rules.slotGranularityMinutes;
  return Math.max(g, Math.ceil(raw / g) * g);
}

/** Okno pracy w danym dniu lokalnym albo `null`, gdy plac jest zamknięty. */
export function operatingWindow(
  localDate: string,
  ctx: Pick<AvailabilityContext, 'rules' | 'operatingHours'>,
): Interval | null {
  const day = ctx.operatingHours.find((d) => d.weekday === isoWeekday(localDate));
  if (!day || day.isClosed || day.opensAtMinute === null || day.closesAtMinute === null) {
    return null;
  }
  return {
    start: localTimeToInstant(localDate, day.opensAtMinute, ctx.rules.timezone),
    end: localTimeToInstant(localDate, day.closesAtMinute, ctx.rules.timezone),
  };
}

function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Największa liczba przedziałów nachodzących na siebie w obrębie `range` (sweep line).
 * Koniec jednego i początek drugiego w tej samej chwili się nie sumują (przedziały półotwarte).
 */
export function peakConcurrency(intervals: readonly Interval[], range: Interval): number {
  const events: [number, number][] = [];
  for (const it of intervals) {
    if (!overlaps(it, range)) continue;
    events.push([Math.max(it.start.getTime(), range.start.getTime()), 1]);
    events.push([Math.min(it.end.getTime(), range.end.getTime()), -1]);
  }
  // Przy równym czasie najpierw zakończenia (-1), potem rozpoczęcia (+1).
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let current = 0;
  let peak = 0;
  for (const [, delta] of events) {
    current += delta;
    peak = Math.max(peak, current);
  }
  return peak;
}

/** Ostatni dzień lokalny, na który można rezerwować (dziś + horyzont). */
export function lastBookableDate(ctx: Pick<AvailabilityContext, 'rules' | 'now'>): string {
  return addLocalDays(localDateOf(ctx.now, ctx.rules.timezone), ctx.rules.bookingHorizonDays);
}

/** Pełna ocena jednego startu – z powodem odmowy (do komunikatu 409). */
export function evaluateStart(
  start: Date,
  vehicleCount: number,
  ctx: AvailabilityContext,
): StartEvaluation {
  return dayEvaluator(localDateOf(start, ctx.rules.timezone), vehicleCount, ctx)(start);
}

/**
 * Ocena startów jednego dnia lokalnego. Wszystko, co zależy tylko od dnia (okno godzin pracy,
 * horyzont, próg wyprzedzenia, blokady i awizacje nachodzące na okno), liczone raz – dla każdego
 * startu zostają porównania liczb. Konwersje stref czasowych (`Intl`) były najdroższą częścią
 * silnika: dla 30 dni × ~64 startów liczyły się tysiące razy (test obciążeniowy E5).
 */
function dayEvaluator(
  localDate: string,
  vehicleCount: number,
  ctx: AvailabilityContext,
): (start: Date) => StartEvaluation {
  const { rules } = ctx;
  const durationMs = handlingMinutes(rules, vehicleCount) * MINUTE;
  const minStart = ctx.now.getTime() + rules.minLeadTimeHours * 60 * MINUTE;
  const beyondHorizon = localDate > lastBookableDate(ctx);
  const window = operatingWindow(localDate, ctx);
  const closures = window ? ctx.closures.filter((c) => overlaps(c, window)) : [];
  const appointments = window ? ctx.appointments.filter((a) => overlaps(a, window)) : [];
  const step = rules.slotGranularityMinutes * MINUTE;

  return (start) => {
    const end = new Date(start.getTime() + durationMs);
    const fail = (reason: SlotUnavailableReason): StartEvaluation => ({ ok: false, reason, end });

    if (vehicleCount > rules.maxVehiclesPerAppointment) {
      return fail(SlotUnavailableReason.TOO_MANY_VEHICLES);
    }
    if (start.getTime() < minStart) return fail(SlotUnavailableReason.IN_PAST_OR_TOO_SOON);
    if (beyondHorizon) return fail(SlotUnavailableReason.BEYOND_HORIZON);
    if (!window || start < window.start || end > window.end) {
      return fail(SlotUnavailableReason.OUTSIDE_OPERATING_HOURS);
    }
    if ((start.getTime() - window.start.getTime()) % step !== 0) {
      return fail(SlotUnavailableReason.OFF_GRID);
    }

    const interval = { start, end };
    if (closures.some((c) => overlaps(c, interval))) return fail(SlotUnavailableReason.CLOSURE);

    if (rules.maxConcurrentTrucks === null)
      return { ok: true, start, end, remainingCapacity: null };
    const peak = peakConcurrency(appointments, interval);
    if (peak >= rules.maxConcurrentTrucks) return fail(SlotUnavailableReason.CAPACITY);
    return { ok: true, start, end, remainingCapacity: rules.maxConcurrentTrucks - peak };
  };
}

/** Wszystkie kandydaty na start w danym dniu (siatka od otwarcia, przedział mieści się w oknie). */
export function candidateStarts(
  localDate: string,
  vehicleCount: number,
  ctx: Pick<AvailabilityContext, 'rules' | 'operatingHours'>,
): Date[] {
  const window = operatingWindow(localDate, ctx);
  if (!window) return [];
  const step = ctx.rules.slotGranularityMinutes * MINUTE;
  const duration = handlingMinutes(ctx.rules, vehicleCount) * MINUTE;
  const starts: Date[] = [];
  for (let t = window.start.getTime(); t + duration <= window.end.getTime(); t += step) {
    starts.push(new Date(t));
  }
  return starts;
}

/** Dostępne godziny startu w danym dniu. */
export function daySlots(
  localDate: string,
  vehicleCount: number,
  ctx: AvailabilityContext,
): SlotCandidate[] {
  const slots: SlotCandidate[] = [];
  const evaluate = dayEvaluator(localDate, vehicleCount, ctx);
  for (const start of candidateStarts(localDate, vehicleCount, ctx)) {
    const result = evaluate(start);
    if (result.ok) {
      slots.push({
        start: result.start,
        end: result.end,
        remainingCapacity: result.remainingCapacity,
      });
    }
  }
  return slots;
}

/** Suma długości części wspólnych przedziałów z `range` (w ms). */
function coveredMs(intervals: readonly Interval[], range: Interval): number {
  return intervals.reduce((sum, it) => {
    const start = Math.max(it.start.getTime(), range.start.getTime());
    const end = Math.min(it.end.getTime(), range.end.getTime());
    return end > start ? sum + (end - start) : sum;
  }, 0);
}

/** Próg poziomu `limited`: wykorzystanie pojemności dnia ≥ 70%. */
export const LIMITED_UTILIZATION_THRESHOLD = 0.7;

export interface DayOccupancy {
  level: OccupancyLevel;
  freeSlotCount: number;
  /** Wykorzystanie pojemności (lawetominuty / (limit × minuty pracy)); `null` bez limitu. */
  utilization: number | null;
}

/**
 * Poziom zajętości dnia dla danej liczby aut:
 * - `closed` – plac nieczynny, cały dzień zablokowany albo dzień poza zakresem rezerwacji,
 * - `full` – brak wolnego startu dla tej liczby aut,
 * - `limited` – wykorzystanie pojemności ≥ 70%,
 * - `free` – pozostałe.
 */
export function dayOccupancy(
  localDate: string,
  vehicleCount: number,
  ctx: AvailabilityContext,
): DayOccupancy {
  const closed: DayOccupancy = { level: 'closed', freeSlotCount: 0, utilization: null };
  const window = operatingWindow(localDate, ctx);
  if (!window) return closed;

  const today = localDateOf(ctx.now, ctx.rules.timezone);
  if (localDate < today || localDate > lastBookableDate(ctx)) return closed;

  const windowMs = window.end.getTime() - window.start.getTime();
  const closedMs = coveredMs(mergeIntervals(ctx.closures), window);
  const openMs = windowMs - closedMs;
  if (openMs <= 0) return closed;

  const freeSlotCount = daySlots(localDate, vehicleCount, ctx).length;
  const limit = ctx.rules.maxConcurrentTrucks;
  const utilization =
    limit === null ? null : Math.min(1, coveredMs(ctx.appointments, window) / (limit * openMs));

  if (freeSlotCount === 0) {
    // Dzień, który miał godziny, ale minął już próg wyprzedzenia, też jest niedostępny do rezerwacji.
    const anyStartLeft = candidateStarts(localDate, vehicleCount, ctx).some(
      (s) => s.getTime() >= ctx.now.getTime() + ctx.rules.minLeadTimeHours * 60 * MINUTE,
    );
    return anyStartLeft
      ? { level: 'full', freeSlotCount, utilization }
      : { ...closed, utilization };
  }
  if (utilization !== null && utilization >= LIMITED_UTILIZATION_THRESHOLD) {
    return { level: 'limited', freeSlotCount, utilization };
  }
  return { level: 'free', freeSlotCount, utilization };
}

/** Scala nachodzące przedziały (blokady mogą się nakładać – nie liczymy czasu podwójnie). */
export function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Interval[] = [];
  for (const it of sorted) {
    const last = merged.at(-1);
    if (last && it.start <= last.end) {
      if (it.end > last.end) last.end = it.end;
    } else {
      merged.push({ start: it.start, end: it.end });
    }
  }
  return merged;
}

/**
 * Najbliższe wolne terminy względem żądanego startu (propozycje przy konflikcie 409).
 * Szuka w dniu żądania i kolejnych (do `searchDays` dni, nie dalej niż horyzont),
 * sortuje po odległości w czasie od żądanego startu.
 */
export function suggestSlots(
  requestedStart: Date,
  vehicleCount: number,
  ctx: AvailabilityContext,
  limit = 3,
  searchDays = 7,
): SlotCandidate[] {
  const tz = ctx.rules.timezone;
  const requestedDay = localDateOf(requestedStart, tz);
  const today = localDateOf(ctx.now, tz);
  const firstDay = requestedDay < today ? today : requestedDay;
  const lastDay = lastBookableDate(ctx);
  const target = requestedStart.getTime();
  const distance = (s: SlotCandidate) => Math.abs(s.start.getTime() - target);
  const byDistance = (a: SlotCandidate, b: SlotCandidate) =>
    distance(a) - distance(b) || a.start.getTime() - b.start.getTime();

  let found: SlotCandidate[] = [];
  for (let i = 0; i < searchDays; i++) {
    const day = addLocalDays(firstDay, i);
    if (day > lastDay) break;
    // Kolejne dni są coraz dalej – przerywamy, gdy początek dnia jest dalej niż k-ty najlepszy wynik.
    if (found.length >= limit) {
      const kth = found[limit - 1]!;
      if (localTimeToInstant(day, 0, tz).getTime() - target > distance(kth)) break;
    }
    found = [...found, ...daySlots(day, vehicleCount, ctx)].sort(byDistance);
  }
  return found.slice(0, limit);
}
