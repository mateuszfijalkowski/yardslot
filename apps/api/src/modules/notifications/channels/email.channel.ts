import { Injectable } from '@nestjs/common';
import type { AppointmentChangedEvent } from '../../events/domain-events.js';
import { type AppointmentMailTemplate, MailQueue } from '../mail/mail-queue.js';
import type { NotificationChannel } from './notification-channel.js';

/** Który mail wysłać po danym zdarzeniu (null = żaden). */
export function mailTemplateFor(event: AppointmentChangedEvent): AppointmentMailTemplate | null {
  switch (event.change) {
    case 'created':
      // Gość → „przyjęte, czeka na weryfikację”; przewoźnik z ważną umową i OCP → od razu potwierdzenie.
      return event.status === 'CONFIRMED' ? 'CONFIRMED' : 'RECEIVED';
    case 'approved':
      return 'CONFIRMED';
    case 'rejected':
      return 'REJECTED';
    case 'cancelled':
      return 'CANCELLED';
    case 'rescheduled':
      return 'RESCHEDULED';
    default:
      return null;
  }
}

/** Kanał e-mail: zdarzenie → zadanie w kolejce (wysyłka asynchroniczna z ponawianiem). */
@Injectable()
export class EmailChannel implements NotificationChannel {
  readonly name = 'email';

  constructor(private readonly queue: MailQueue) {}

  async handle(event: AppointmentChangedEvent): Promise<void> {
    const template = mailTemplateFor(event);
    if (!template) return;
    await this.queue.enqueue({
      type: 'appointment',
      template,
      appointmentId: event.appointmentId,
      ...(event.reason && { reason: event.reason }),
      ...(event.previousStartAt && { previousStartAt: event.previousStartAt }),
    });
  }
}
