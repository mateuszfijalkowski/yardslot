import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { EmailChannel } from './channels/email.channel.js';
import { NOTIFICATION_CHANNELS } from './channels/notification-channel.js';
import { BullMailQueue, MailQueue } from './mail/mail-queue.js';
import { MailTransport, SmtpMailTransport } from './mail/mail-transport.js';
import { MailProcessor } from './mail/mail.processor.js';
import { MailWorker } from './mail/mail.worker.js';
import { NotificationsService } from './notifications.service.js';
import { ReminderScheduler } from './reminder-scheduler.js';

/**
 * Powiadomienia: zdarzenia awizacji → kanały (e-mail) → kolejka BullMQ → worker → SMTP.
 */
@Module({
  imports: [AppointmentsModule],
  providers: [
    { provide: MailQueue, useClass: BullMailQueue },
    { provide: MailTransport, useClass: SmtpMailTransport },
    MailProcessor,
    MailWorker,
    EmailChannel,
    {
      provide: NOTIFICATION_CHANNELS,
      useFactory: (email: EmailChannel) => [email],
      inject: [EmailChannel],
    },
    NotificationsService,
    ReminderScheduler,
  ],
  exports: [MailQueue, MailProcessor, NotificationsService],
})
export class NotificationsModule {}
