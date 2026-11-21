import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Subscription } from 'rxjs';
import { ClockService } from '../../common/clock/clock.js';
import { type AppointmentChangedEvent, DomainEvents } from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailQueue } from './mail/mail-queue.js';

const DAY = 86_400_000;

/** Identyfikator zaplanowanego przypomnienia (bez `:` – ograniczenie BullMQ). */
export const reminderJobId = (appointmentId: string) => `reminder-${appointmentId}`;

/**
 * Przypomnienie 24 h przed przyjazdem: opóźnione zadanie przy potwierdzeniu,
 * przeplanowane przy zmianie terminu, usuwane przy anulowaniu/odrzuceniu/wjeździe.
 * Zabezpieczenie na wypadek utraty zadania: sweeper w `MaintenanceService`; idempotencję zapewnia
 * `reminderSentAt` (sprawdzane w workerze maili).
 */
@Injectable()
export class ReminderScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderScheduler.name);
  private subscription: Subscription | null = null;

  constructor(
    private readonly events: DomainEvents,
    private readonly queue: MailQueue,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  onModuleInit(): void {
    this.subscription = this.events.appointmentChanges.subscribe((event) => {
      this.handle(event).catch((error: unknown) =>
        this.logger.error(`Przypomnienie dla ${event.appointmentId}: ${String(error)}`),
      );
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  async handle(event: AppointmentChangedEvent): Promise<void> {
    const jobId = reminderJobId(event.appointmentId);
    const reschedulable = ['created', 'approved', 'rescheduled'].includes(event.change);
    if (event.status !== 'CONFIRMED') {
      // Anulowana, odrzucona, na placu, przełożona przez gościa (wraca do weryfikacji)…
      await this.queue.remove(jobId);
      return;
    }
    if (!reschedulable) return;

    const appointment = await this.prisma.appointment.findUnique({
      where: { id: event.appointmentId },
      select: { startAt: true, reminderSentAt: true },
    });
    if (!appointment || appointment.reminderSentAt) return;
    const delayMs = appointment.startAt.getTime() - DAY - this.clock.now().getTime();
    if (delayMs <= 0) {
      // Potwierdzenie na mniej niż dobę przed przyjazdem – przypomnienie byłoby zbędne.
      await this.queue.remove(jobId);
      return;
    }
    await this.queue.enqueue(
      { type: 'appointment', template: 'REMINDER', appointmentId: event.appointmentId },
      { delayMs, jobId },
    );
  }
}
