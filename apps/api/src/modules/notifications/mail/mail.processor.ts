import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type AppointmentStatus, UserRole } from '@yardslot/shared';
import QRCode from 'qrcode';
import { ClockService } from '../../../common/clock/clock.js';
import type { Env } from '../../../config/env.js';
import { appointmentIcs } from '../../appointments/appointment-ics.js';
import { ManageTokensService } from '../../appointments/manage-tokens.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AppointmentMailTemplate, MailJob } from './mail-queue.js';
import { type MailAttachment, MailTransport } from './mail-transport.js';
import { renderOcpExpiringMail } from './templates/admin-mail.js';
import { renderAppointmentMail } from './templates/appointment-mail.js';

/** Mail ma sens tylko, jeśli awizacja nadal jest w oczekiwanym stanie (np. potwierdzenie po anulowaniu – nie). */
const EXPECTED_STATUS: Record<AppointmentMailTemplate, readonly AppointmentStatus[]> = {
  RECEIVED: ['PENDING_VERIFICATION'],
  CONFIRMED: ['CONFIRMED'],
  REJECTED: ['REJECTED'],
  CANCELLED: ['CANCELLED'],
  RESCHEDULED: ['PENDING_VERIFICATION', 'CONFIRMED'],
  REMINDER: ['CONFIRMED'],
};

const WITH_QR = new Set<AppointmentMailTemplate>(['CONFIRMED', 'RESCHEDULED', 'REMINDER']);
const WITH_LINK = new Set<AppointmentStatus>(['PENDING_VERIFICATION', 'CONFIRMED']);

export type MailResult = 'sent' | 'skipped';

/**
 * Wykonanie zadania z kolejki: odczyt aktualnego stanu → treść → załączniki (QR, .ics) → wysyłka.
 * Wyjątek = ponowienie przez BullMQ (z wykładniczym odstępem).
 */
@Injectable()
export class MailProcessor {
  private readonly logger = new Logger(MailProcessor.name);
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly transport: MailTransport,
    private readonly manageTokens: ManageTokensService,
    private readonly clock: ClockService,
    config: ConfigService<Env, true>,
  ) {
    this.webUrl = (
      config.get('PUBLIC_WEB_URL', { infer: true }) ?? config.get('WEB_ORIGIN', { infer: true })
    ).replace(/\/$/, '');
  }

  async process(job: MailJob): Promise<MailResult> {
    return job.type === 'appointment' ? this.appointmentMail(job) : this.ocpExpiring(job);
  }

  private async appointmentMail(
    job: Extract<MailJob, { type: 'appointment' }>,
  ): Promise<MailResult> {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: job.appointmentId },
      include: { yard: true },
    });
    if (!appointment || appointment.anonymizedAt)
      return this.skip(job, 'brak awizacji lub dane usunięte');
    if (!EXPECTED_STATUS[job.template].includes(appointment.status)) {
      return this.skip(job, `status ${appointment.status}`);
    }
    if (job.template === 'REMINDER' && appointment.reminderSentAt) {
      return this.skip(job, 'przypomnienie już wysłane');
    }

    const yard = {
      name: appointment.yard.name,
      address: appointment.yard.address,
      timezone: appointment.yard.timezone,
    };
    let link: { kind: 'manage' | 'panel'; url: string; expiresAt?: Date } | null = null;
    if (WITH_LINK.has(appointment.status)) {
      if (appointment.carrierCompanyId) {
        link = { kind: 'panel', url: `${this.webUrl}/przewoznik` };
      } else {
        const issued = await this.manageTokens.issue(appointment.id, appointment.endAt);
        link = {
          kind: 'manage',
          url: `${this.webUrl}/zarzadzaj/${issued.token}`,
          expiresAt: issued.expiresAt,
        };
      }
    }

    const confirmed = appointment.status === 'CONFIRMED';
    const withQr = WITH_QR.has(job.template) && confirmed;
    const mail = renderAppointmentMail({
      template: job.template,
      appointment,
      yard,
      link,
      reason: job.reason ?? null,
      previousStartAt: job.previousStartAt ? new Date(job.previousStartAt) : null,
      ...(withQr && { qrCid: 'qr-check-in' }),
    });

    const attachments: MailAttachment[] = [];
    if (withQr) {
      attachments.push({
        filename: `wjazd-${appointment.checkInCode}.png`,
        // QR zawiera wyłącznie kod check-in – bez danych osobowych.
        content: await QRCode.toBuffer(appointment.checkInCode, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 360,
        }),
        contentType: 'image/png',
        cid: 'qr-check-in',
      });
    }
    if (confirmed || job.template === 'CANCELLED') {
      attachments.push({
        filename: `${appointment.referenceNumber}.ics`,
        content: appointmentIcs(appointment, yard, this.clock.now()),
        contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
      });
    }

    await this.transport.send({ to: appointment.contactEmail, ...mail, attachments });

    if (job.template === 'REMINDER') {
      // Idempotencja: znacznik po wysyłce (sweeper i zaplanowane zadanie nie wyślą drugi raz).
      await this.prisma.appointment.updateMany({
        where: { id: appointment.id, reminderSentAt: null },
        data: { reminderSentAt: this.clock.now() },
      });
    }
    return 'sent';
  }

  private async ocpExpiring(job: Extract<MailJob, { type: 'ocp-expiring' }>): Promise<MailResult> {
    const [companies, admins] = await Promise.all([
      this.prisma.carrierCompany.findMany({
        where: { id: { in: job.companyIds } },
        orderBy: { ocpValidUntil: 'asc' },
        select: { name: true, ocpValidUntil: true, ocpInsurer: true },
      }),
      this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true },
        select: { email: true },
      }),
    ]);
    if (companies.length === 0 || admins.length === 0)
      return this.skip(job, 'brak firm lub adminów');
    const mail = renderOcpExpiringMail(
      companies,
      `${this.webUrl}/admin/przewoznicy`,
      this.clock.now(),
    );
    for (const admin of admins) await this.transport.send({ to: admin.email, ...mail });
    return 'sent';
  }

  private skip(job: MailJob, why: string): MailResult {
    const what = job.type === 'appointment' ? `${job.template} ${job.appointmentId}` : job.type;
    this.logger.log(`Pominięto mail ${what}: ${why}`);
    return 'skipped';
  }
}
