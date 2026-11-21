import { Injectable, Logger } from '@nestjs/common';
import { AppointmentStatus, CarrierCompanyStatus } from '@yardslot/shared';
import { addDays } from 'date-fns';
import { ClockService } from '../../common/clock/clock.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { localDateOf } from '../availability/domain/local-time.js';
import { MailQueue } from '../notifications/mail/mail-queue.js';
import { reminderJobId } from '../notifications/reminder-scheduler.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Ostrzeżenie o OCP wygasającym w ciągu tylu dni. */
export const OCP_WARNING_DAYS = 14;
/** Zastępcze dane kontaktowe po anonimizacji (domena przykładowa – nie trafi do nikogo). */
export const ANONYMIZED_NAME = 'Dane usunięte';
export const ANONYMIZED_EMAIL = 'anonimizacja@example.com';

/**
 * Zadania cykliczne (uruchamiane przez kolejkę `maintenance`, ale testowalne bezpośrednio):
 * no-show, sweeper przypomnień, anonimizacja danych gości (RODO), ostrzeżenia o wygasającym OCP.
 * Każde zadanie jest idempotentne – ponowne uruchomienie nie zmienia już przetworzonych danych.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly queue: MailQueue,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  /** Potwierdzone awizacje bez wjazdu po `noShowAfterMinutes` od startu → NO_SHOW (aktor: system). */
  async runNoShowSweep(): Promise<number> {
    const now = this.clock.now();
    const yards = await this.prisma.yard.findMany({
      select: { id: true, noShowAfterMinutes: true },
    });
    let marked = 0;
    for (const yard of yards) {
      const overdue = await this.prisma.appointment.findMany({
        where: {
          yardId: yard.id,
          status: AppointmentStatus.CONFIRMED,
          startAt: { lt: new Date(now.getTime() - yard.noShowAfterMinutes * MINUTE) },
        },
        select: { id: true },
        take: 500,
      });
      for (const { id } of overdue) {
        try {
          await this.appointments.applyTransition(id, 'MARK_NO_SHOW', {
            kind: 'SYSTEM',
            userId: null,
            ip: null,
          });
          marked++;
        } catch (error) {
          // Np. równoległy wjazd tej samej lawety – status zmienił się w międzyczasie.
          this.logger.warn(`No-show ${id} pominięty: ${String(error)}`);
        }
      }
    }
    if (marked > 0) this.logger.log(`Oznaczono „nie przyjechał”: ${marked}`);
    return marked;
  }

  /**
   * Zabezpieczenie przypomnień: potwierdzone awizacje w oknie 1–24 h przed startem, bez wysłanego
   * przypomnienia, potwierdzone wcześniej niż dobę przed startem (wtedy przypomnienie było należne).
   */
  async runReminderSweep(): Promise<number> {
    const now = this.clock.now();
    const due = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT a."id" FROM "Appointment" a
      WHERE a."status" = 'CONFIRMED'
        AND a."reminderSentAt" IS NULL
        AND a."startAt" > ${new Date(now.getTime() + 60 * MINUTE)}
        AND a."startAt" <= ${new Date(now.getTime() + DAY)}
        AND EXISTS (
          SELECT 1 FROM "AppointmentEvent" e
          WHERE e."appointmentId" = a."id"
            AND e."toStatus" = 'CONFIRMED'
            AND e."createdAt" <= a."startAt" - interval '24 hours'
        )
      LIMIT 500`;
    for (const { id } of due) {
      // jobId: jeśli zaplanowane zadanie wciąż istnieje, BullMQ nie doda duplikatu.
      await this.queue.enqueue(
        { type: 'appointment', template: 'REMINDER', appointmentId: id },
        { jobId: reminderJobId(id), keepExisting: true },
      );
    }
    return due.length;
  }

  /**
   * RODO: dane kontaktowe gości usuwane po `guestDataRetentionDays` od końca awizacji.
   * Zostaje to, co potrzebne do statystyk (termin, typ, liczba aut, status), bez osób i linków.
   */
  async runAnonymization(): Promise<number> {
    const now = this.clock.now();
    const yards = await this.prisma.yard.findMany({
      select: { id: true, guestDataRetentionDays: true },
    });
    let total = 0;
    for (const yard of yards) {
      const before = new Date(now.getTime() - yard.guestDataRetentionDays * DAY);
      const where = {
        yardId: yard.id,
        carrierCompanyId: null,
        anonymizedAt: null,
        endAt: { lt: before },
      };
      const [, result] = await this.prisma.$transaction([
        this.prisma.manageToken.deleteMany({ where: { appointment: where } }),
        this.prisma.appointment.updateMany({
          where,
          data: {
            contactName: ANONYMIZED_NAME,
            contactEmail: ANONYMIZED_EMAIL,
            driverName: null,
            driverPhone: null,
            carrierNote: null,
            anonymizedAt: now,
          },
        }),
      ]);
      total += result.count;
    }
    if (total > 0) {
      await this.audit.log({
        action: 'gdpr.guests_anonymized',
        entityType: 'Appointment',
        metadata: { count: total },
      });
      this.logger.log(`Zanonimizowano dane gości w awizacjach: ${total}`);
    }
    return total;
  }

  /**
   * Ostrzeżenie do adminów o OCP wygasającym w ciągu 14 dni – raz na polisę (znacznik
   * `ocpWarningSentFor` = data ważności, dla której wysłano ostrzeżenie).
   */
  async runOcpWarnings(): Promise<number> {
    const now = this.clock.now();
    // Daty umów/OCP to dni kalendarzowe – „dziś” liczone w strefie placu (UI: jeden plac).
    const yard = await this.prisma.yard.findFirst({ select: { timezone: true } });
    const today = new Date(`${localDateOf(now, yard?.timezone ?? 'Europe/Warsaw')}T00:00:00.000Z`);
    const limit = addDays(today, OCP_WARNING_DAYS);
    const companies = await this.prisma.carrierCompany.findMany({
      where: { status: CarrierCompanyStatus.ACTIVE, ocpValidUntil: { gte: today, lte: limit } },
      select: { id: true, ocpValidUntil: true, ocpWarningSentFor: true },
    });
    const pending = companies.filter(
      (c) => c.ocpWarningSentFor?.getTime() !== c.ocpValidUntil.getTime(),
    );
    if (pending.length === 0) return 0;
    await this.queue.enqueue({ type: 'ocp-expiring', companyIds: pending.map((c) => c.id) });
    for (const company of pending) {
      await this.prisma.carrierCompany.update({
        where: { id: company.id },
        data: { ocpWarningSentFor: company.ocpValidUntil },
      });
    }
    return pending.length;
  }
}
