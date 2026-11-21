import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  type AppointmentCalendarQuery,
  type AppointmentListQuery,
  AppointmentStatus,
  AppointmentType,
  type CreateGuestAppointment,
  type CreateNoteRequest,
  normalizeVin,
  type SlotConflictDetails,
  SlotUnavailableReason,
  type UpdateAppointmentRequest,
} from '@yardslot/shared';
import { ClockService } from '../../common/clock/clock.js';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import {
  formatReferenceNumber,
  generateCheckInCode,
  generateToken,
  sha256,
} from '../../common/security/tokens.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { localDateOf, localDayBounds } from '../availability/domain/local-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { YardWithHours } from '../yards/yard.mapper.js';
import { YardsService } from '../yards/yards.service.js';
import { COMPANY_SELECT, PERSON_SELECT } from './appointment.mapper.js';
import { BOOKING_TX_OPTIONS, lockYardDays, nextReferenceSequence } from './booking-lock.js';
import {
  EDITABLE_STATUSES,
  planTransition,
  type Transition,
  type TransitionError,
} from './domain/state-machine.js';

const DAY = 86_400_000;
/** Link zarządzania dla gościa ważny do 7 dni po zakończeniu awizacji. */
const MANAGE_TOKEN_VALID_AFTER_END_MS = 7 * DAY;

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

/**
 * Awizacje: rezerwacja (transakcja + blokada doradcza dnia), edycja i przekładanie personelu,
 * przejścia maszyny stanów, notatki i historia.
 */
@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yards: YardsService,
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  // ───────────────────────────── Rezerwacja gościa ─────────────────────────────

  async createGuest(dto: CreateGuestAppointment, meta: RequestMeta) {
    const yard = await this.yards.resolvePublic(dto.yardId);
    this.assertVehicleLimit(yard, dto.vehicleCount);
    const start = new Date(dto.startAt);
    const manageToken = generateToken();

    const appointment = await this.prisma.$transaction(async (tx) => {
      // 1) blokada dnia → 2) sprawdzenie dostępności → 3) zapis. Wszystko w jednej transakcji.
      await lockYardDays(tx, yard.id, [localDateOf(start, yard.timezone)]);
      const evaluation = await this.availability.evaluate(yard, start, dto.vehicleCount, { tx });
      if (!evaluation.ok) throw this.slotConflict(yard, evaluation);

      const now = this.clock.now();
      const year = Number(localDateOf(now, yard.timezone).slice(0, 4));
      const referenceNumber = formatReferenceNumber(year, await nextReferenceSequence(tx, year));
      return tx.appointment.create({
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
          manageTokenHash: sha256(manageToken),
          manageTokenExpiresAt: new Date(
            evaluation.end.getTime() + MANAGE_TOKEN_VALID_AFTER_END_MS,
          ),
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
    }, BOOKING_TX_OPTIONS);

    return { appointment, manageToken };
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
    const existing = await this.get(id);
    const yard = await this.yards.get(existing.yardId);
    const newStart = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const newCount = dto.vehicleCount ?? existing.vehicleCount;
    const timingChanged =
      newStart.getTime() !== existing.startAt.getTime() || newCount !== existing.vehicleCount;
    this.assertVehicleLimit(yard, newCount);

    return this.prisma.$transaction(async (tx) => {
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
      const vins = dto.vins ?? current.vins;
      assertVinRules(current.type, newCount, vins);

      let endAt = current.endAt;
      if (timingChanged) {
        const evaluation = await this.availability.evaluate(yard, newStart, newCount, {
          tx,
          excludeAppointmentId: id,
          staffOverride: true,
        });
        if (!evaluation.ok) throw this.slotConflict(yard, evaluation);
        endAt = evaluation.end;
      }

      const data: Prisma.AppointmentUpdateInput = {
        startAt: newStart,
        endAt,
        vehicleCount: newCount,
        vins,
        ...(dto.documentNumber !== undefined && { documentNumber: dto.documentNumber }),
        ...(dto.truckPlate !== undefined && { truckPlate: dto.truckPlate }),
        ...(dto.trailerPlate !== undefined && { trailerPlate: dto.trailerPlate }),
        ...(dto.driverName !== undefined && { driverName: dto.driverName }),
        ...(dto.driverPhone !== undefined && { driverPhone: dto.driverPhone }),
        ...(dto.carrierNote !== undefined && { carrierNote: dto.carrierNote }),
      };
      const changedFields = Object.keys(dto).filter(
        (key) => dto[key as keyof UpdateAppointmentRequest] !== undefined,
      );
      const updated = await tx.appointment.update({
        where: { id },
        data: {
          ...data,
          events: {
            create: {
              actorType: 'USER',
              actorUserId: actor.id,
              action: timingChanged ? 'RESCHEDULED' : 'UPDATED',
              fromStatus: current.status,
              toStatus: current.status,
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
      await this.audit.log(
        {
          action: timingChanged ? 'appointment.rescheduled' : 'appointment.updated',
          entityType: 'Appointment',
          entityId: id,
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { fields: changedFields },
        },
        tx,
      );
      return updated;
    }, BOOKING_TX_OPTIONS);
  }

  // ───────────────────────────── Przejścia stanów ─────────────────────────────

  async transition(
    id: string,
    transition: Transition,
    actor: AuthUser,
    meta: RequestMeta,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.get(id, tx);
      const yard = await this.yards.get(current.yardId, tx);
      const plan = planTransition(transition, {
        appointment: current,
        rules: yard,
        actor: 'STAFF',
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
        data: { status: plan.to, ...plan.patch },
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
          actorType: 'USER',
          actorUserId: actor.id,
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
          actorUserId: actor.id,
          ip: meta.ip,
          metadata: { from: plan.from, to: plan.to },
        },
        tx,
      );
      return this.get(id, tx);
    });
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
