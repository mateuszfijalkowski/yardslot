import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  type YardImpactQuery,
  type ClosureListQuery,
  type ClosureRequest,
  timeOfDayToMinutes,
  type UpdateOperatingHoursRequest,
  type UpdateYardRequest,
  yardRulesSchema,
} from '@yardslot/shared';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { eachLocalDate, localDateOf } from '../availability/domain/local-time.js';
import { DomainEvents } from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toYardRules, type YardWithHours } from './yard.mapper.js';

/** Konfiguracja placu: dane podstawowe, reguły dostępności, godziny pracy, blokady. */
@Injectable()
export class YardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
  ) {}

  list(): Promise<YardWithHours[]> {
    return this.prisma.yard.findMany({
      include: { operatingHours: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async get(id: string, client: Prisma.TransactionClient = this.prisma): Promise<YardWithHours> {
    const yard = await client.yard.findUnique({ where: { id }, include: { operatingHours: true } });
    if (!yard) throw notFound('Nie znaleziono placu.');
    return yard;
  }

  /**
   * Plac dla endpointów publicznych: wskazany (aktywny) albo domyślny – najstarszy aktywny.
   * Model obsługuje wiele placów, UI na start jeden.
   */
  async resolvePublic(yardId?: string): Promise<YardWithHours> {
    const yard = await this.prisma.yard.findFirst({
      where: { isActive: true, ...(yardId ? { id: yardId } : {}) },
      include: { operatingHours: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!yard) {
      throw notFound(yardId ? 'Nie znaleziono placu.' : 'Plac nie został jeszcze skonfigurowany.');
    }
    return yard;
  }

  async update(
    id: string,
    dto: UpdateYardRequest,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<YardWithHours> {
    const yard = await this.prisma.$transaction(async (tx) => {
      const current = await this.get(id, tx);
      const before = toYardRules(current);
      // Reguły po scaleniu sprawdzamy w całości (zależności między polami, np. no-show ≥ tolerancja).
      const merged = yardRulesSchema.safeParse({ ...before, ...dto.rules });
      if (!merged.success) {
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ErrorCode.VALIDATION_FAILED,
          'Przesłane dane są niepoprawne.',
          merged.error.issues.map((i) => ({
            path: ['rules', ...i.path.map(String)].join('.'),
            code: i.code,
            message: i.message,
          })),
        );
      }
      await tx.yard.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.address !== undefined && { address: dto.address }),
          ...(dto.timezone !== undefined && { timezone: dto.timezone }),
          ...merged.data,
        },
      });
      const changes = diff(
        { name: current.name, address: current.address, timezone: current.timezone, ...before },
        {
          name: dto.name ?? current.name,
          address: dto.address ?? current.address,
          timezone: dto.timezone ?? current.timezone,
          ...merged.data,
        },
      );
      await this.audit.log(
        {
          action: 'yard.updated',
          entityType: 'Yard',
          entityId: id,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { changes } as Prisma.InputJsonValue,
        },
        tx,
      );
      return this.get(id, tx);
    });
    // Reguły (limity, czasy obsługi, horyzont) zmieniają dostępność wszystkich dni.
    this.events.publishAvailability({ yardId: id, dates: null });
    return yard;
  }

  async replaceOperatingHours(
    id: string,
    dto: UpdateOperatingHoursRequest,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<YardWithHours> {
    const yard = await this.prisma.$transaction(async (tx) => {
      await this.get(id, tx);
      for (const day of dto.days) {
        const data = {
          isClosed: day.isClosed,
          opensAtMinute: day.opensAt === null ? null : timeOfDayToMinutes(day.opensAt),
          closesAtMinute: day.closesAt === null ? null : timeOfDayToMinutes(day.closesAt),
        };
        await tx.operatingHours.upsert({
          where: { yardId_weekday: { yardId: id, weekday: day.weekday } },
          create: { yardId: id, weekday: day.weekday, ...data },
          update: data,
        });
      }
      await this.audit.log(
        {
          action: 'yard.operating_hours.updated',
          entityType: 'Yard',
          entityId: id,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { days: dto.days },
        },
        tx,
      );
      return this.get(id, tx);
    });
    this.events.publishAvailability({ yardId: id, dates: null });
    return yard;
  }

  async listClosures(yardId: string, query: ClosureListQuery) {
    await this.get(yardId);
    return this.prisma.closure.findMany({
      where: {
        yardId,
        // Blokady nachodzące na zakres [from, to).
        ...(query.to && { startsAt: { lt: new Date(query.to) } }),
        ...(query.from && { endsAt: { gt: new Date(query.from) } }),
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  /** Aktywne awizacje nachodzące na przedział – podgląd przed dodaniem blokady. */
  async impact(yardId: string, query: YardImpactQuery) {
    await this.get(yardId);
    const where = {
      yardId,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      startAt: { lt: new Date(query.to) },
      endAt: { gt: new Date(query.from) },
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({
        where,
        orderBy: { startAt: 'asc' },
        take: 50,
        select: {
          id: true,
          referenceNumber: true,
          status: true,
          startAt: true,
          endAt: true,
          truckPlate: true,
          companyName: true,
          carrierCompany: { select: { name: true } },
        },
      }),
    ]);
    return {
      total,
      items: items.map((a) => ({
        id: a.id,
        referenceNumber: a.referenceNumber,
        status: a.status,
        startAt: a.startAt.toISOString(),
        endAt: a.endAt.toISOString(),
        truckPlate: a.truckPlate,
        company: a.carrierCompany?.name ?? a.companyName,
      })),
    };
  }

  async createClosure(yardId: string, dto: ClosureRequest, actor: AuthUser, meta: RequestMeta) {
    const { closure, timezone } = await this.prisma.$transaction(async (tx) => {
      const yard = await this.get(yardId, tx);
      const closure = await tx.closure.create({
        data: {
          yardId,
          startsAt: new Date(dto.startsAt),
          endsAt: new Date(dto.endsAt),
          reason: dto.reason,
          createdById: actor.id,
        },
      });
      await this.audit.log(
        {
          action: 'closure.created',
          entityType: 'Closure',
          entityId: closure.id,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { yardId, startsAt: dto.startsAt, endsAt: dto.endsAt, reason: dto.reason },
        },
        tx,
      );
      return { closure, timezone: yard.timezone };
    });
    this.publishClosureDays(yardId, closure, timezone);
    return closure;
  }

  /** Dni (w strefie placu) objęte blokadą – do odświeżenia dostępności na żywo. */
  private publishClosureDays(
    yardId: string,
    closure: { startsAt: Date; endsAt: Date },
    timezone: string,
  ): void {
    const last = new Date(closure.endsAt.getTime() - 1);
    const dates = eachLocalDate(
      localDateOf(closure.startsAt, timezone),
      localDateOf(last, timezone),
    ).slice(0, 62);
    this.events.publishAvailability({ yardId, dates });
  }

  async deleteClosure(yardId: string, closureId: string, actor: AuthUser, meta: RequestMeta) {
    const { closure, timezone } = await this.prisma.$transaction(async (tx) => {
      const yard = await this.get(yardId, tx);
      const closure = await tx.closure.findFirst({ where: { id: closureId, yardId } });
      if (!closure) throw notFound('Nie znaleziono blokady.');
      await tx.closure.delete({ where: { id: closureId } });
      await this.audit.log(
        {
          action: 'closure.deleted',
          entityType: 'Closure',
          entityId: closureId,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: {
            yardId,
            startsAt: closure.startsAt.toISOString(),
            endsAt: closure.endsAt.toISOString(),
            reason: closure.reason,
          },
        },
        tx,
      );
      return { closure, timezone: yard.timezone };
    });
    this.publishClosureDays(yardId, closure, timezone);
  }
}

/** Zmienione pola { pole: [przed, po] } – do logu audytu (reguły placu nie są danymi osobowymi). */
function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, [unknown, unknown]> {
  const changes: Record<string, [unknown, unknown]> = {};
  for (const key of Object.keys(after)) {
    if (before[key] !== after[key]) changes[key] = [before[key] ?? null, after[key] ?? null];
  }
  return changes;
}
