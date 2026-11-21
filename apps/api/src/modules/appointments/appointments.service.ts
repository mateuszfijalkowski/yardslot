import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  type AppointmentCalendarQuery,
  type AppointmentListQuery,
  AppointmentStatus,
  AppointmentType,
  type CarrierAppointment,
  type CarrierUpdateAppointmentRequest,
  type CreateGuestAppointment,
  type CreateNoteRequest,
  type RemoveVehicleRequest,
  type GuestUpdateAppointmentRequest,
  normalizeVin,
  type SlotConflictDetails,
  SlotUnavailableReason,
  type UpdateAppointmentRequest,
} from '@yardslot/shared';
import { ClockService } from '../../common/clock/clock.js';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import { toCsv } from '../../common/csv/csv.js';
import { formatLocal } from '../../common/format/pl-format.js';
import { formatReferenceNumber, generateCheckInCode } from '../../common/security/tokens.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { handlingMinutes } from '../availability/domain/availability-engine.js';
import { localDateOf, localDayBounds } from '../availability/domain/local-time.js';
import {
  type AppointmentChange,
  type AppointmentChangedEvent,
  type ChangeActor,
  DomainEvents,
} from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { YardWithHours } from '../yards/yard.mapper.js';
import { YardsService } from '../yards/yards.service.js';
import { COMPANY_SELECT, PERSON_SELECT } from './appointment.mapper.js';
import { BOOKING_TX_OPTIONS, lockYardDays, nextReferenceSequence } from './booking-lock.js';
import {
  type ActorKind,
  EDITABLE_STATUSES,
  planTransition,
  type Transition,
  type TransitionError,
} from './domain/state-machine.js';
import { ManageTokensService } from './manage-tokens.service.js';
import {
  CARRIER_PROBLEM_MESSAGES,
  CarrierVerificationProvider,
} from '../carriers/carrier-verification.js';

const TRANSITION_ERRORS: Record<TransitionError, { status: HttpStatus; message: string }> = {
  INVALID_STATUS: {
    status: HttpStatus.CONFLICT,
    message: 'Tej operacji nie można wykonać w obecnym statusie awizacji.',
  },
  REASON_REQUIRED: { status: HttpStatus.UNPROCESSABLE_ENTITY, message: 'Podaj powód.' },
  CANCELLATION_CUTOFF_PASSED: {
    status: HttpStatus.CONFLICT,
    message: 'Minął termin, do którego można samodzielnie anulować awizację.',
  },
  CHECK_IN_WRONG_DAY: {
    status: HttpStatus.CONFLICT,
    message: 'Wjazd można zarejestrować tylko w dniu awizacji.',
  },
  NO_SHOW_TOO_EARLY: {
    status: HttpStatus.CONFLICT,
    message: 'Za wcześnie na oznaczenie „nie przyjechał” – nie minęła tolerancja spóźnienia.',
  },
};

const TRANSITION_AUDIT: Record<Transition, string> = {
  APPROVE: 'appointment.approved',
  REJECT: 'appointment.rejected',
  CANCEL: 'appointment.cancelled',
  CHECK_IN: 'appointment.checked_in',
  CHECK_OUT: 'appointment.checked_out',
  MARK_NO_SHOW: 'appointment.no_show',
};

const TRANSITION_CHANGE: Record<Transition, AppointmentChange> = {
  APPROVE: 'approved',
  REJECT: 'rejected',
  CANCEL: 'cancelled',
  CHECK_IN: 'checked_in',
  CHECK_OUT: 'checked_out',
  MARK_NO_SHOW: 'no_show',
};

/** Kto wykonuje przejście: personel / przewoźnik (konto), gość (link), system (cron). */
export interface TransitionActor {
  kind: ActorKind;
  userId: string | null;
  ip: string | null;
}

export const staffActor = (user: AuthUser, meta: RequestMeta): TransitionActor => ({
  kind: user.role === 'CARRIER' ? 'CARRIER' : 'STAFF',
  userId: user.id,
  ip: meta.ip,
});

const EVENT_ACTOR_TYPE: Record<ActorKind, 'USER' | 'GUEST' | 'SYSTEM'> = {
  STAFF: 'USER',
  CARRIER: 'USER',
  GUEST: 'GUEST',
  SYSTEM: 'SYSTEM',
};

/**
 * Awizacje: rezerwacja (transakcja + blokada doradcza dnia), edycja i przekładanie personelu,
 * przejścia maszyny stanów, notatki i historia. Po zatwierdzeniu zmiany ogłasza zdarzenie
 * domenowe (powiadomienia, przypomnienia, odświeżanie na żywo).
 */
@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yards: YardsService,
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly manageTokens: ManageTokensService,
    private readonly events: DomainEvents,
    private readonly carrierVerification: CarrierVerificationProvider,
  ) {}

  /** Zdarzenie po commicie – odbiorcy (maile, SSE) działają poza transakcją i żądaniem. */
  private publish(
    change: AppointmentChange,
    appointment: { id: string; yardId: string; status: AppointmentStatus },
    actor: ChangeActor,
    affected: { dates: string[] },
    extra: Pick<AppointmentChangedEvent, 'reason' | 'previousStartAt'> = {},
  ): void {
    this.events.publish({
      change,
      appointmentId: appointment.id,
      yardId: appointment.yardId,
      status: appointment.status,
      actor,
      affectedDates: [...new Set(affected.dates)],
      ...extra,
    });
  }

  // ───────────────────────────── Rezerwacja gościa ─────────────────────────────

  async createGuest(dto: CreateGuestAppointment, meta: RequestMeta) {
    const yard = await this.yards.resolvePublic(dto.yardId);
    this.assertVehicleLimit(yard, dto.vehicleCount);
    const start = new Date(dto.startAt);

    const { appointment, manageToken } = await this.prisma.$transaction(async (tx) => {
      // 1) blokada dnia → 2) sprawdzenie dostępności → 3) zapis. Wszystko w jednej transakcji.
      await lockYardDays(tx, yard.id, [localDateOf(start, yard.timezone)]);
      const evaluation = await this.availability.evaluate(yard, start, dto.vehicleCount, { tx });
      if (!evaluation.ok) throw this.slotConflict(yard, evaluation);

      const now = this.clock.now();
      const year = Number(localDateOf(now, yard.timezone).slice(0, 4));
      const referenceNumber = formatReferenceNumber(year, await nextReferenceSequence(tx, year));
      const created = await tx.appointment.create({
        data: {
          referenceNumber,
          yardId: yard.id,
          type: dto.type,
          status: AppointmentStatus.PENDING_VERIFICATION,
          startAt: start,
          endAt: evaluation.end,
          vehicleCount: dto.vehicleCount,
          documentNumber: dto.documentNumber,
          vins: dto.vins,
          truckPlate: dto.truckPlate,
          trailerPlate: dto.trailerPlate ?? null,
          driverName: dto.driverName ?? null,
          driverPhone: dto.driverPhone ?? null,
          contactName: dto.contactName,
          contactEmail: dto.contactEmail,
          companyName: dto.companyName,
          carrierNote: dto.carrierNote ?? null,
          checkInCode: await this.uniqueCheckInCode(tx),
          events: {
            create: {
              actorType: 'GUEST',
              action: 'CREATED',
              toStatus: AppointmentStatus.PENDING_VERIFICATION,
              // Bez danych osobowych w metadanych (RODO) – tylko kontekst techniczny.
              metadata: { channel: 'public-form', ipPresent: meta.ip !== null },
            },
          },
        },
      });
      // Token linku zarządzania dla strony potwierdzenia (mail dostaje własny – ADR 0012).
      const issued = await this.manageTokens.issue(created.id, created.endAt, tx);
      return { appointment: created, manageToken: issued };
    }, BOOKING_TX_OPTIONS);

    this.publish('created', appointment, 'GUEST', {
      dates: [localDateOf(appointment.startAt, yard.timezone)],
    });
    return {
      appointment,
      manageToken: manageToken.token,
      manageTokenExpiresAt: manageToken.expiresAt,
    };
  }

  // ───────────────────────────── Rezerwacja przewoźnika (konto) ─────────────────────────────

  /**
   * Przewoźnik z kontem: firma aktywna, umowa i OCP ważne w dniu awizacji → od razu CONFIRMED
   *. W przeciwnym razie 409 z powodami blokady. Kontakt = dane konta.
   */
  async createForCarrier(dto: CarrierAppointment, user: AuthUser, meta: RequestMeta) {
    const companyId = this.requireCompany(user);
    const yard = await this.yards.resolvePublic(dto.yardId);
    this.assertVehicleLimit(yard, dto.vehicleCount);
    const start = new Date(dto.startAt);
    await this.assertCarrierEligible(companyId, yard.timezone, start);

    const appointment = await this.prisma.$transaction(async (tx) => {
      await lockYardDays(tx, yard.id, [localDateOf(start, yard.timezone)]);
      const evaluation = await this.availability.evaluate(yard, start, dto.vehicleCount, { tx });
      if (!evaluation.ok) throw this.slotConflict(yard, evaluation);

      const year = Number(localDateOf(this.clock.now(), yard.timezone).slice(0, 4));
      const referenceNumber = formatReferenceNumber(year, await nextReferenceSequence(tx, year));
      return tx.appointment.create({
        data: {
          referenceNumber,
          yardId: yard.id,
          type: dto.type,
          status: AppointmentStatus.CONFIRMED,
          startAt: start,
          endAt: evaluation.end,
          vehicleCount: dto.vehicleCount,
          documentNumber: dto.documentNumber,
          vins: dto.vins,
          truckPlate: dto.truckPlate,
          trailerPlate: dto.trailerPlate ?? null,
          driverName: dto.driverName ?? null,
          driverPhone: dto.driverPhone ?? null,
          contactName: `${user.firstName} ${user.lastName}`,
          contactEmail: user.email,
          companyName: null,
          carrierCompanyId: companyId,
          createdByUserId: user.id,
          carrierNote: dto.carrierNote ?? null,
          checkInCode: await this.uniqueCheckInCode(tx),
          events: {
            create: {
              actorType: 'USER',
              actorUserId: user.id,
              action: 'CREATED',
              toStatus: AppointmentStatus.CONFIRMED,
              metadata: { channel: 'carrier-panel', autoConfirmed: true },
            },
          },
        },
        include: { carrierCompany: COMPANY_SELECT },
      });
    }, BOOKING_TX_OPTIONS);

    await this.audit.log({
      action: 'appointment.created_by_carrier',
      entityType: 'Appointment',
      entityId: appointment.id,
      actorUserId: user.id,
      ip: meta.ip,
    });
    this.publish('created', appointment, 'CARRIER', {
      dates: [localDateOf(appointment.startAt, yard.timezone)],
    });
    return appointment;
  }

  /** Awizacja przewoźnika – tylko własnej firmy (inaczej 404, bez zdradzania, że istnieje: IDOR). */
  async getForCarrier(id: string, user: AuthUser) {
    const companyId = this.requireCompany(user);
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, carrierCompanyId: companyId },
      include: { carrierCompany: COMPANY_SELECT },
    });
    if (!appointment) throw notFound('Nie znaleziono awizacji.');
    return appointment;
  }

  listForCarrier(query: AppointmentListQuery, user: AuthUser) {
    return this.list({ ...query, carrierCompanyId: this.requireCompany(user) });
  }

  async updateByCarrier(
    id: string,
    dto: CarrierUpdateAppointmentRequest,
    user: AuthUser,
    meta: RequestMeta,
  ) {
    const current = await this.getForCarrier(id, user);
    if (dto.startAt) {
      const yard = await this.yards.get(current.yardId);
      await this.assertCarrierEligible(
        current.carrierCompanyId!,
        yard.timezone,
        new Date(dto.startAt),
      );
    }
    return this.applyUpdate(id, dto, staffActor(user, meta));
  }

  async cancelByCarrier(id: string, user: AuthUser, meta: RequestMeta, reason?: string) {
    await this.getForCarrier(id, user);
    return this.applyTransition(id, 'CANCEL', staffActor(user, meta), reason);
  }

  private requireCompany(user: AuthUser): string {
    if (!user.carrierCompanyId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.FORBIDDEN,
        'Konto przewoźnika nie jest przypisane do firmy.',
      );
    }
    return user.carrierCompanyId;
  }

  private async assertCarrierEligible(companyId: string, timezone: string, start: Date) {
    const today = localDateOf(this.clock.now(), timezone);
    const result = await this.carrierVerification.verify(
      companyId,
      today,
      localDateOf(start, timezone),
    );
    if (!result.canBook) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.CARRIER_NOT_ELIGIBLE,
        result.problems.map((p) => CARRIER_PROBLEM_MESSAGES[p]).join(' '),
        { problems: result.problems },
      );
    }
  }

  private assertVehicleLimit(yard: YardWithHours, vehicleCount: number): void {
    if (vehicleCount > yard.maxVehiclesPerAppointment) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.VALIDATION_FAILED,
        'Przesłane dane są niepoprawne.',
        [
          {
            path: 'vehicleCount',
            code: 'too_big',
            message: `Jedna awizacja może obejmować najwyżej ${yard.maxVehiclesPerAppointment} aut.`,
          },
        ],
      );
    }
  }

  /** Kod check-in jest unikalny w bazie; przy (bardzo mało prawdopodobnej) kolizji losujemy ponownie. */
  private async uniqueCheckInCode(tx: Prisma.TransactionClient): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateCheckInCode();
      const exists = await tx.appointment.findUnique({
        where: { checkInCode: code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    throw new Error('Nie udało się wygenerować unikalnego kodu check-in');
  }

  private slotConflict(
    yard: YardWithHours,
    evaluation: { reason: SlotUnavailableReason; suggestions: SlotConflictDetails['suggestions'] },
  ): AppException {
    const messages: Record<SlotUnavailableReason, string> = {
      IN_PAST_OR_TOO_SOON: `Termin musi przypadać co najmniej ${yard.minLeadTimeHours} h od teraz.`,
      BEYOND_HORIZON: `Rezerwacje przyjmujemy najwyżej ${yard.bookingHorizonDays} dni naprzód.`,
      OFF_GRID: `Godzina startu musi wypadać co ${yard.slotGranularityMinutes} min od otwarcia placu.`,
      OUTSIDE_OPERATING_HOURS:
        'Plac w tym czasie nie pracuje – cała obsługa musi zmieścić się w godzinach pracy.',
      CLOSURE: 'W tym czasie plac jest zablokowany.',
      CAPACITY: 'Ten termin jest już zajęty – brak wolnego miejsca dla lawety.',
      TOO_MANY_VEHICLES: `Jedna awizacja może obejmować najwyżej ${yard.maxVehiclesPerAppointment} aut.`,
    };
    const details: SlotConflictDetails = {
      reason: evaluation.reason,
      suggestions: evaluation.suggestions,
    };
    return new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.SLOT_UNAVAILABLE,
      messages[evaluation.reason],
      details,
    );
  }

  // ───────────────────────────── Odczyt (personel) ─────────────────────────────

  /** Lekka lista do kalendarza personelu – zakres dni w strefie placu domyślnego, bez paginacji. */
  async calendar(query: AppointmentCalendarQuery) {
    const { timezone } = await this.yards.resolvePublic();
    const items = await this.prisma.appointment.findMany({
      where: {
        startAt: { lt: localDayBounds(query.to, timezone).end },
        endAt: { gt: localDayBounds(query.from, timezone).start },
        ...(!query.includeInactive && {
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES, 'COMPLETED', 'NO_SHOW'] },
        }),
      },
      orderBy: { startAt: 'asc' },
      take: 5000,
      select: {
        id: true,
        referenceNumber: true,
        type: true,
        status: true,
        startAt: true,
        endAt: true,
        vehicleCount: true,
        truckPlate: true,
        companyName: true,
        carrierCompany: { select: { name: true } },
      },
    });
    return items.map((a) => ({
      id: a.id,
      referenceNumber: a.referenceNumber,
      type: a.type,
      status: a.status,
      startAt: a.startAt.toISOString(),
      endAt: a.endAt.toISOString(),
      vehicleCount: a.vehicleCount,
      truckPlate: a.truckPlate,
      company: a.carrierCompany?.name ?? a.companyName,
    }));
  }

  async list(query: AppointmentListQuery) {
    const where = await this.listWhere(query);
    const orderBy: Prisma.AppointmentOrderByWithRelationInput[] = [
      { [query.sort]: query.order },
      { id: 'asc' }, // stabilna kolejność przy równych wartościach (paginacja)
    ];
    const [total, items] = await this.prisma.$transaction([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { carrierCompany: COMPANY_SELECT },
      }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  /** Eksport CSV z tymi samymi filtrami co lista (bez paginacji, maks. 10 000 wierszy). */
  async exportCsv(query: AppointmentListQuery, actor: AuthUser, meta: RequestMeta) {
    const where = await this.listWhere(query);
    const { timezone } = await this.yards.resolvePublic();
    const rows = await this.prisma.appointment.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { id: 'asc' }],
      take: EXPORT_LIMIT,
      include: { carrierCompany: COMPANY_SELECT },
    });
    await this.audit.log({
      action: 'appointment.exported',
      entityType: 'Appointment',
      actorUserId: actor.id,
      ip: meta.ip,
      metadata: {
        count: rows.length,
        filters: Object.keys(query).filter(
          (k) => !['page', 'pageSize', 'sort', 'order'].includes(k),
        ),
      },
    });
    const when = (d: Date | null) => (d ? formatLocal(d, timezone, 'yyyy-MM-dd HH:mm') : '');
    return toCsv(
      CSV_HEADER,
      rows.map((a) => [
        a.referenceNumber,
        STATUS_LABEL[a.status],
        a.type === 'DELIVERY' ? 'Dostawa' : 'Odbiór',
        when(a.startAt),
        when(a.endAt),
        a.vehicleCount,
        a.truckPlate,
        a.trailerPlate,
        a.documentNumber,
        a.vins.join(' '),
        a.carrierCompany?.name ?? a.companyName,
        a.contactName,
        a.contactEmail,
        a.driverName,
        a.driverPhone,
        a.arrivedLate ? 'tak' : '',
        when(a.checkedInAt),
        when(a.completedAt),
      ]),
    );
  }

  private async listWhere(query: AppointmentListQuery): Promise<Prisma.AppointmentWhereInput> {
    const where: Prisma.AppointmentWhereInput = {
      ...(query.status?.length && { status: { in: query.status } }),
      ...(query.type && { type: query.type }),
      ...(query.carrierCompanyId && { carrierCompanyId: query.carrierCompanyId }),
    };
    if (query.from || query.to) {
      // Zakres dni w strefie placu domyślnego (UI obsługuje na start jeden plac).
      const { timezone } = await this.yards.resolvePublic();
      where.startAt = {
        ...(query.from && { gte: localDayBounds(query.from, timezone).start }),
        ...(query.to && { lt: localDayBounds(query.to, timezone).end }),
      };
    }
    if (query.q) where.OR = searchConditions(query.q);
    return where;
  }

  async get(id: string, client: Prisma.TransactionClient = this.prisma) {
    const appointment = await client.appointment.findUnique({
      where: { id },
      include: { carrierCompany: COMPANY_SELECT },
    });
    if (!appointment) throw notFound('Nie znaleziono awizacji.');
    return appointment;
  }

  // ───────────────────────────── Edycja i przełożenie (personel) ─────────────────────────────

  async update(id: string, dto: UpdateAppointmentRequest, actor: AuthUser, meta: RequestMeta) {
    return this.applyUpdate(id, dto, staffActor(actor, meta));
  }

  /**
   * Wspólna ścieżka edycji (personel i gość). Gość: zmiany do przyjazdu, przełożenie tylko do
   * `cancellationCutoffHours` przed startem i z regułami publicznymi (wyprzedzenie, horyzont);
   * przełożenie potwierdzonej awizacji wraca do weryfikacji (decyzja Mateusza, E1).
   */
  private async applyUpdate(
    id: string,
    dto: UpdateAppointmentRequest | GuestUpdateAppointmentRequest | CarrierUpdateAppointmentRequest,
    actor: TransitionActor,
  ) {
    const isGuest = actor.kind === 'GUEST';
    // Samoobsługa (gość, przewoźnik): przełożenie do cutoffu i z regułami publicznymi.
    const selfService = isGuest || actor.kind === 'CARRIER';
    const existing = await this.get(id);
    const yard = await this.yards.get(existing.yardId);
    const newStart = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const newCount = dto.vehicleCount ?? existing.vehicleCount;
    const timingChanged =
      newStart.getTime() !== existing.startAt.getTime() || newCount !== existing.vehicleCount;
    this.assertVehicleLimit(yard, newCount);

    const result = await this.prisma.$transaction(async (tx) => {
      if (timingChanged) {
        await lockYardDays(tx, yard.id, [
          localDateOf(existing.startAt, yard.timezone),
          localDateOf(newStart, yard.timezone),
        ]);
      }
      // Odczyt po blokadzie – stan mógł się zmienić od pierwszego odczytu.
      const current = await this.get(id, tx);
      if (!EDITABLE_STATUSES.includes(current.status)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.INVALID_STATUS_TRANSITION,
          'Tej awizacji nie można już edytować (status końcowy lub laweta na placu).',
        );
      }
      if (selfService && timingChanged && this.clock.now() > changeCutoff(current.startAt, yard)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.INVALID_STATUS_TRANSITION,
          `Termin można zmienić samodzielnie najpóźniej ${yard.cancellationCutoffHours} h przed przyjazdem.`,
          { error: 'CANCELLATION_CUTOFF_PASSED' },
        );
      }
      const vins = dto.vins ?? current.vins;
      assertVinRules(current.type, newCount, vins);

      let endAt = current.endAt;
      if (timingChanged) {
        const evaluation = await this.availability.evaluate(yard, newStart, newCount, {
          tx,
          excludeAppointmentId: id,
          staffOverride: !selfService,
        });
        if (!evaluation.ok) throw this.slotConflict(yard, evaluation);
        endAt = evaluation.end;
      }
      const nextStatus =
        isGuest && timingChanged && current.status === AppointmentStatus.CONFIRMED
          ? AppointmentStatus.PENDING_VERIFICATION
          : current.status;

      const staffDto = dto as UpdateAppointmentRequest;
      const data: Prisma.AppointmentUpdateInput = {
        startAt: newStart,
        endAt,
        vehicleCount: newCount,
        vins,
        status: nextStatus,
        // Nowy termin = nowa wersja w kalendarzu i nowe przypomnienie.
        ...(timingChanged && { icsSequence: { increment: 1 }, reminderSentAt: null }),
        ...(staffDto.documentNumber !== undefined && { documentNumber: staffDto.documentNumber }),
        ...(dto.truckPlate !== undefined && { truckPlate: dto.truckPlate }),
        ...(dto.trailerPlate !== undefined && { trailerPlate: dto.trailerPlate }),
        ...(dto.driverName !== undefined && { driverName: dto.driverName }),
        ...(dto.driverPhone !== undefined && { driverPhone: dto.driverPhone }),
        ...(staffDto.carrierNote !== undefined && { carrierNote: staffDto.carrierNote }),
      };
      const changedFields = Object.keys(dto).filter(
        (key) => dto[key as keyof typeof dto] !== undefined,
      );
      const updated = await tx.appointment.update({
        where: { id },
        data: {
          ...data,
          events: {
            create: {
              actorType: EVENT_ACTOR_TYPE[actor.kind],
              actorUserId: actor.userId,
              action: timingChanged ? 'RESCHEDULED' : 'UPDATED',
              fromStatus: current.status,
              toStatus: nextStatus,
              metadata: {
                fields: changedFields,
                ...(timingChanged && {
                  from: {
                    startAt: current.startAt.toISOString(),
                    vehicleCount: current.vehicleCount,
                  },
                  to: { startAt: newStart.toISOString(), vehicleCount: newCount },
                }),
              },
            },
          },
        },
        include: { carrierCompany: COMPANY_SELECT },
      });
      if (timingChanged) await this.manageTokens.extendAll(id, endAt, tx);
      await this.audit.log(
        {
          action: `${timingChanged ? 'appointment.rescheduled' : 'appointment.updated'}${selfService ? `_by_${actor.kind.toLowerCase()}` : ''}`,
          entityType: 'Appointment',
          entityId: id,
          actorUserId: actor.userId,
          ip: actor.ip,
          metadata: { fields: changedFields },
        },
        tx,
      );
      return { updated, previous: current };
    }, BOOKING_TX_OPTIONS);

    const { updated, previous } = result;
    this.publish(
      timingChanged ? 'rescheduled' : 'updated',
      updated,
      actor.kind,
      {
        dates: [
          localDateOf(previous.startAt, yard.timezone),
          localDateOf(updated.startAt, yard.timezone),
        ],
      },
      timingChanged ? { previousStartAt: previous.startAt.toISOString() } : {},
    );
    return updated;
  }

  // ───────────────────────────── Przejścia stanów ─────────────────────────────

  async transition(
    id: string,
    transition: Transition,
    actor: AuthUser,
    meta: RequestMeta,
    reason?: string,
  ) {
    return this.applyTransition(id, transition, staffActor(actor, meta), reason);
  }

  /** Przejście maszyny stanów w transakcji (personel, przewoźnik, gość lub system). */
  async applyTransition(
    id: string,
    transition: Transition,
    actor: TransitionActor,
    reason?: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await this.get(id, tx);
      const yard = await this.yards.get(current.yardId, tx);
      const plan = planTransition(transition, {
        appointment: current,
        rules: yard,
        actor: actor.kind,
        reason,
        now: this.clock.now(),
      });
      if (!plan.ok) {
        const { status, message } = TRANSITION_ERRORS[plan.error];
        throw new AppException(
          status,
          status === HttpStatus.UNPROCESSABLE_ENTITY
            ? ErrorCode.VALIDATION_FAILED
            : ErrorCode.INVALID_STATUS_TRANSITION,
          message,
          plan.error === 'REASON_REQUIRED'
            ? [{ path: 'reason', code: 'custom', message: 'Podaj powód.' }]
            : { error: plan.error, status: current.status },
        );
      }
      // Warunek na status źródłowy: dwie równoległe akcje (np. dwóch dyspozytorów) – wygrywa jedna.
      const { count } = await tx.appointment.updateMany({
        where: { id, status: plan.from },
        data: {
          status: plan.to,
          ...plan.patch,
          // Anulowanie = nowa wersja wydarzenia w kalendarzu (.ics ze STATUS:CANCELLED).
          ...(transition === 'CANCEL' && { icsSequence: { increment: 1 } }),
        },
      });
      if (count === 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.INVALID_STATUS_TRANSITION,
          'Status awizacji zmienił się w międzyczasie. Odśwież dane.',
        );
      }
      await tx.appointmentEvent.create({
        data: {
          appointmentId: id,
          actorType: EVENT_ACTOR_TYPE[actor.kind],
          actorUserId: actor.userId,
          action: plan.action,
          fromStatus: plan.from,
          toStatus: plan.to,
          reason: reason?.trim() || null,
          metadata:
            plan.patch.arrivedLate !== undefined ? { arrivedLate: plan.patch.arrivedLate } : {},
        },
      });
      await this.audit.log(
        {
          action: TRANSITION_AUDIT[transition],
          entityType: 'Appointment',
          entityId: id,
          actorUserId: actor.userId,
          ip: actor.ip,
          metadata: { from: plan.from, to: plan.to, actor: actor.kind },
        },
        tx,
      );
      return { appointment: await this.get(id, tx), timezone: yard.timezone };
    });

    this.publish(
      TRANSITION_CHANGE[transition],
      updated.appointment,
      actor.kind,
      { dates: [localDateOf(updated.appointment.startAt, updated.timezone)] },
      { reason: reason?.trim() || null },
    );
    return updated.appointment;
  }

  /**
   * Laweta nie zabrała jednego auta (backlog B1): awizacja zapisuje faktyczną liczbę aut,
   * czas obsługi się skraca (zwalnia pojemność), w historii zdarzenie z VIN-em i powodem.
   * Tylko potwierdzone i na placu, nie ostatnie auto (wtedy anulowanie lub „nie przyjechał”).
   */
  async removeVehicle(id: string, dto: RemoveVehicleRequest, actor: AuthUser, meta: RequestMeta) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await this.get(id, tx);
      const yard = await this.yards.get(current.yardId, tx);
      const rule = (message: string) =>
        new AppException(HttpStatus.CONFLICT, ErrorCode.BUSINESS_RULE_VIOLATION, message);
      if (!REMOVABLE_STATUSES.has(current.status)) {
        throw rule('Auto można usunąć tylko z awizacji potwierdzonej lub z lawetą na placu.');
      }
      if (current.vehicleCount <= 1) {
        throw rule('To ostatnie auto w awizacji – użyj anulowania albo „nie przyjechał”.');
      }
      let vins = current.vins;
      if (dto.vin) {
        if (!vins.includes(dto.vin)) {
          throw new AppException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            ErrorCode.VALIDATION_FAILED,
            'Przesłane dane są niepoprawne.',
            [{ path: 'vin', code: 'custom', message: 'Tego VIN-u nie ma w awizacji.' }],
          );
        }
        vins = vins.filter((v) => v !== dto.vin);
      } else if (vins.length >= current.vehicleCount) {
        // Wszystkie auta mają VIN – trzeba wskazać, którego nie zabrano.
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ErrorCode.VALIDATION_FAILED,
          'Przesłane dane są niepoprawne.',
          [{ path: 'vin', code: 'custom', message: 'Wskaż VIN auta, którego nie zabrano.' }],
        );
      }
      const vehicleCount = current.vehicleCount - 1;
      const endAt = new Date(
        current.startAt.getTime() + handlingMinutes(yard, vehicleCount) * 60_000,
      );
      const result = await tx.appointment.update({
        where: { id },
        data: {
          vehicleCount,
          vins,
          endAt,
          events: {
            create: {
              actorType: 'USER',
              actorUserId: actor.id,
              action: 'VEHICLE_REMOVED',
              fromStatus: current.status,
              toStatus: current.status,
              reason: dto.reason.trim(),
              metadata: {
                vin: dto.vin ?? null,
                from: current.vehicleCount,
                to: vehicleCount,
              },
            },
          },
        },
        include: { carrierCompany: COMPANY_SELECT },
      });
      await this.audit.log(
        {
          action: 'appointment.vehicle_removed',
          entityType: 'Appointment',
          entityId: id,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { from: current.vehicleCount, to: vehicleCount },
        },
        tx,
      );
      return { result, timezone: yard.timezone };
    });
    this.publish('updated', updated.result, 'STAFF', {
      dates: [localDateOf(updated.result.startAt, updated.timezone)],
    });
    return updated.result;
  }

  /** Brama: wjazd po kodzie z QR lub wpisanym ręcznie. */
  async checkInByCode(code: string, actor: AuthUser, meta: RequestMeta) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { checkInCode: code.trim().toUpperCase() },
      select: { id: true },
    });
    if (!appointment) throw notFound('Nie znaleziono awizacji o tym kodzie.');
    return this.transition(appointment.id, 'CHECK_IN', actor, meta);
  }

  // ───────────────────────────── Link zarządzania (gość) ─────────────────────────────

  /** Awizacja z placem dla tokenu z linku (404 nieznany, 410 wygasły). */
  async getByManageToken(token: string) {
    const id = await this.manageTokens.resolve(token);
    return this.getWithYard(id);
  }

  async updateByGuest(token: string, dto: GuestUpdateAppointmentRequest, meta: RequestMeta) {
    const id = await this.manageTokens.resolve(token);
    await this.applyUpdate(id, dto, { kind: 'GUEST', userId: null, ip: meta.ip });
    return this.getWithYard(id);
  }

  async cancelByGuest(token: string, meta: RequestMeta) {
    const id = await this.manageTokens.resolve(token);
    await this.applyTransition(id, 'CANCEL', { kind: 'GUEST', userId: null, ip: meta.ip });
    return this.getWithYard(id);
  }

  private getWithYard(id: string) {
    return this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: { yard: true } });
  }

  // ───────────────────────────── Notatki i historia ─────────────────────────────

  async listNotes(id: string) {
    await this.get(id);
    return this.prisma.appointmentNote.findMany({
      where: { appointmentId: id },
      orderBy: { createdAt: 'asc' },
      include: { author: PERSON_SELECT },
    });
  }

  async addNote(id: string, dto: CreateNoteRequest, actor: AuthUser) {
    await this.get(id);
    return this.prisma.appointmentNote.create({
      data: { appointmentId: id, authorId: actor.id, body: dto.body },
      include: { author: PERSON_SELECT },
    });
  }

  async history(id: string) {
    await this.get(id);
    return this.prisma.appointmentEvent.findMany({
      where: { appointmentId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { actor: PERSON_SELECT },
    });
  }
}

const EXPORT_LIMIT = 10_000;

/** Z jakich statusów można usunąć auto z awizacji (backlog B1). */
const REMOVABLE_STATUSES = new Set<AppointmentStatus>(['CONFIRMED', 'CHECKED_IN']);

const CSV_HEADER = [
  'Numer',
  'Status',
  'Typ',
  'Start',
  'Koniec',
  'Liczba aut',
  'Laweta',
  'Naczepa',
  'Dokument',
  'VIN-y',
  'Firma',
  'Kontakt',
  'E-mail',
  'Kierowca',
  'Telefon kierowcy',
  'Spóźnienie',
  'Wjazd',
  'Wyjazd',
] as const;

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  PENDING_VERIFICATION: 'Do weryfikacji',
  CONFIRMED: 'Potwierdzona',
  REJECTED: 'Odrzucona',
  CANCELLED: 'Anulowana',
  CHECKED_IN: 'Na placu',
  COMPLETED: 'Zakończona',
  NO_SHOW: 'Nie przyjechał',
};

/** Do kiedy przewoźnik/gość może sam przełożyć lub anulować awizację. */
export function changeCutoff(startAt: Date, yard: { cancellationCutoffHours: number }): Date {
  return new Date(startAt.getTime() - yard.cancellationCutoffHours * 3_600_000);
}

/** Wyszukiwarka: nr ref., kod check-in, rejestracje, VIN, nr dokumentu, firma, kontakt. */
function searchConditions(raw: string): Prisma.AppointmentWhereInput[] {
  const q = raw.trim();
  const compact = q.replace(/[\s-]+/g, '').toUpperCase();
  const insensitive = { contains: q, mode: Prisma.QueryMode.insensitive };
  return [
    { referenceNumber: insensitive },
    { checkInCode: compact },
    { truckPlate: { contains: compact } },
    { trailerPlate: { contains: compact } },
    { documentNumber: insensitive },
    { vins: { has: normalizeVin(q) } },
    { companyName: insensitive },
    { contactName: insensitive },
    { carrierCompany: { name: insensitive } },
  ];
}

/** Reguły VIN na stanie po edycji – PICKUP: tyle VIN-ów co aut; DELIVERY: nie więcej. */
function assertVinRules(
  type: AppointmentType,
  vehicleCount: number,
  vins: readonly string[],
): void {
  let message: string | null = null;
  if (vins.length > vehicleCount) {
    message = `Podano ${vins.length} VIN-ów, a liczba aut to ${vehicleCount}.`;
  } else if (type === AppointmentType.PICKUP && vins.length !== vehicleCount) {
    message = 'Przy odbiorze podaj VIN każdego auta (liczba VIN-ów = liczba aut).';
  }
  if (message) {
    throw new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCode.VALIDATION_FAILED,
      'Przesłane dane są niepoprawne.',
      [{ path: 'vins', code: 'custom', message }],
    );
  }
}
