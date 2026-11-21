import { Injectable } from '@nestjs/common';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  type AvailabilityQuery,
  type AvailabilityResponse,
  type SlotsQuery,
  type SlotsResponse,
} from '@yardslot/shared';
import { ClockService } from '../../common/clock/clock.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toEngineOperatingHours, toEngineRules, type YardWithHours } from '../yards/yard.mapper.js';
import {
  type AvailabilityContext,
  dayOccupancy,
  daySlots,
  evaluateStart,
  handlingMinutes,
  type SlotCandidate,
  suggestSlots,
} from './domain/availability-engine.js';
import { eachLocalDate, localDateOf, localDayBounds } from './domain/local-time.js';

export interface ContextOptions {
  /** Pomija awizację (przy przekładaniu nie koliduje sama ze sobą). */
  excludeAppointmentId?: string;
  /** Klient transakcji – odczyt w tej samej transakcji, w której zapisujemy (blokada doradcza). */
  tx?: Prisma.TransactionClient;
  /**
   * Personel (dyspozytor przekłada awizację) nie podlega oknu rezerwacji dla przewoźników:
   * bez minimalnego wyprzedzenia i z horyzontem rocznym. Godziny, blokady i limit obowiązują zawsze.
   */
  staffOverride?: boolean;
}

/**
 * Warstwa między silnikiem (czyste funkcje) a bazą: ładuje reguły placu, blokady i aktywne
 * awizacje z badanego zakresu i przekazuje je do silnika.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async loadContext(
    yard: YardWithHours,
    range: { start: Date; end: Date },
    options: ContextOptions = {},
  ): Promise<AvailabilityContext> {
    const client = options.tx ?? this.prisma;
    const [closures, appointments] = await Promise.all([
      client.closure.findMany({
        where: { yardId: yard.id, startsAt: { lt: range.end }, endsAt: { gt: range.start } },
        select: { startsAt: true, endsAt: true },
      }),
      client.appointment.findMany({
        where: {
          yardId: yard.id,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
          startAt: { lt: range.end },
          endAt: { gt: range.start },
          ...(options.excludeAppointmentId && { id: { not: options.excludeAppointmentId } }),
        },
        select: { startAt: true, endAt: true },
      }),
    ]);
    return {
      rules: options.staffOverride
        ? { ...toEngineRules(yard), minLeadTimeHours: 0, bookingHorizonDays: 366 }
        : toEngineRules(yard),
      operatingHours: toEngineOperatingHours(yard.operatingHours),
      closures: closures.map((c) => ({ start: c.startsAt, end: c.endsAt })),
      appointments: appointments.map((a) => ({ start: a.startAt, end: a.endAt })),
      now: this.clock.now(),
    };
  }

  /** Kontekst dla jednego dnia lokalnego (godziny pracy zawsze mieszczą się w dobie). */
  loadDayContext(yard: YardWithHours, localDate: string, options: ContextOptions = {}) {
    return this.loadContext(yard, localDayBounds(localDate, yard.timezone), options);
  }

  async getAvailability(
    yard: YardWithHours,
    query: AvailabilityQuery,
  ): Promise<AvailabilityResponse> {
    const start = localDayBounds(query.from, yard.timezone).start;
    const end = localDayBounds(query.to, yard.timezone).end;
    const ctx = await this.loadContext(yard, { start, end });
    return {
      yardId: yard.id,
      timezone: yard.timezone,
      vehicleCount: query.vehicleCount,
      durationMinutes: handlingMinutes(ctx.rules, query.vehicleCount),
      days: eachLocalDate(query.from, query.to).map((date) => {
        const { level, freeSlotCount } = dayOccupancy(date, query.vehicleCount, ctx);
        return { date, level, freeSlotCount };
      }),
    };
  }

  async getSlots(yard: YardWithHours, query: SlotsQuery): Promise<SlotsResponse> {
    const ctx = await this.loadDayContext(yard, query.date);
    return {
      yardId: yard.id,
      date: query.date,
      timezone: yard.timezone,
      durationMinutes: handlingMinutes(ctx.rules, query.vehicleCount),
      level: dayOccupancy(query.date, query.vehicleCount, ctx).level,
      slots: daySlots(query.date, query.vehicleCount, ctx).map(toSlotDto),
    };
  }

  /**
   * Ocena konkretnego startu + propozycje przy odmowie. Wołane wewnątrz transakcji rezerwacji,
   * po założeniu blokady doradczej – odczyt widzi wszystkie zatwierdzone wcześniej rezerwacje dnia.
   */
  async evaluate(
    yard: YardWithHours,
    start: Date,
    vehicleCount: number,
    options: ContextOptions = {},
  ) {
    const localDate = localDateOf(start, yard.timezone);
    const ctx = await this.loadDayContext(yard, localDate, options);
    const result = evaluateStart(start, vehicleCount, ctx);
    if (result.ok) return { ok: true as const, end: result.end };
    // Propozycje mogą wypaść w kolejnych dniach – ładujemy szerszy kontekst (poza transakcją wystarczy).
    const wide = await this.loadContext(
      yard,
      {
        start: localDayBounds(localDate, yard.timezone).start,
        end: new Date(start.getTime() + 8 * 86_400_000),
      },
      options,
    );
    return {
      ok: false as const,
      reason: result.reason,
      suggestions: suggestSlots(start, vehicleCount, wide).map(toSlotDto),
    };
  }
}

export function toSlotDto(slot: SlotCandidate) {
  return {
    startAt: slot.start.toISOString(),
    endAt: slot.end.toISOString(),
    remainingCapacity: slot.remainingCapacity,
  };
}
