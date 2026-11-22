import {
  type ClosureResponse,
  minutesToTimeOfDay,
  type OperatingHoursDay,
  type YardInfoResponse,
  type YardResponse,
} from '@yardslot/shared';
import type { Closure, OperatingHours, Yard } from '../../generated/prisma/client.js';
import type {
  EngineOperatingDay,
  EngineRules,
} from '../availability/domain/availability-engine.js';

export type YardWithHours = Yard & { operatingHours: OperatingHours[] };

/** Tydzień zawsze w komplecie (brak wiersza dla dnia = dzień zamknięty). */
export function toOperatingHoursDays(rows: readonly OperatingHours[]): OperatingHoursDay[] {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const row = rows.find((r) => r.weekday === weekday);
    if (!row || row.isClosed || row.opensAtMinute === null || row.closesAtMinute === null) {
      return { weekday, isClosed: true, opensAt: null, closesAt: null };
    }
    return {
      weekday,
      isClosed: false,
      opensAt: minutesToTimeOfDay(row.opensAtMinute),
      closesAt: minutesToTimeOfDay(row.closesAtMinute),
    };
  });
}

export function toYardRules(yard: Yard): YardResponse['rules'] {
  return {
    maxConcurrentTrucks: yard.maxConcurrentTrucks,
    baseHandlingMinutes: yard.baseHandlingMinutes,
    minutesPerVehicle: yard.minutesPerVehicle,
    slotGranularityMinutes: yard.slotGranularityMinutes,
    maxVehiclesPerAppointment: yard.maxVehiclesPerAppointment,
    bookingHorizonDays: yard.bookingHorizonDays,
    minLeadTimeHours: yard.minLeadTimeHours,
    cancellationCutoffHours: yard.cancellationCutoffHours,
    lateToleranceMinutes: yard.lateToleranceMinutes,
    noShowAfterMinutes: yard.noShowAfterMinutes,
    personalDataRetentionDays: yard.personalDataRetentionDays,
    requireDispatcherApproval: yard.requireDispatcherApproval,
  };
}

export function toYardResponse(yard: YardWithHours): YardResponse {
  return {
    id: yard.id,
    name: yard.name,
    timezone: yard.timezone,
    address: yard.address,
    isActive: yard.isActive,
    rules: toYardRules(yard),
    operatingHours: toOperatingHoursDays(yard.operatingHours),
    updatedAt: yard.updatedAt.toISOString(),
  };
}

export function toYardInfoResponse(yard: YardWithHours): YardInfoResponse {
  return {
    id: yard.id,
    name: yard.name,
    address: yard.address,
    timezone: yard.timezone,
    slotGranularityMinutes: yard.slotGranularityMinutes,
    maxVehiclesPerAppointment: yard.maxVehiclesPerAppointment,
    bookingHorizonDays: yard.bookingHorizonDays,
    minLeadTimeHours: yard.minLeadTimeHours,
    cancellationCutoffHours: yard.cancellationCutoffHours,
    requireDispatcherApproval: yard.requireDispatcherApproval,
    operatingHours: toOperatingHoursDays(yard.operatingHours),
  };
}

export function toClosureResponse(closure: Closure): ClosureResponse {
  return {
    id: closure.id,
    yardId: closure.yardId,
    startsAt: closure.startsAt.toISOString(),
    endsAt: closure.endsAt.toISOString(),
    reason: closure.reason,
    createdAt: closure.createdAt.toISOString(),
  };
}

export function toEngineRules(yard: Yard): EngineRules {
  return {
    timezone: yard.timezone,
    maxConcurrentTrucks: yard.maxConcurrentTrucks,
    baseHandlingMinutes: yard.baseHandlingMinutes,
    minutesPerVehicle: yard.minutesPerVehicle,
    slotGranularityMinutes: yard.slotGranularityMinutes,
    maxVehiclesPerAppointment: yard.maxVehiclesPerAppointment,
    bookingHorizonDays: yard.bookingHorizonDays,
    minLeadTimeHours: yard.minLeadTimeHours,
  };
}

export function toEngineOperatingHours(rows: readonly OperatingHours[]): EngineOperatingDay[] {
  return rows.map((r) => ({
    weekday: r.weekday,
    isClosed: r.isClosed,
    opensAtMinute: r.opensAtMinute,
    closesAtMinute: r.closesAtMinute,
  }));
}
