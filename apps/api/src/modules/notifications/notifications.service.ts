import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Subscription } from 'rxjs';
import { type AppointmentChangedEvent, DomainEvents } from '../events/domain-events.js';
import {
  NOTIFICATION_CHANNELS,
  type NotificationChannel,
} from './channels/notification-channel.js';

/**
 * Rozsyła zdarzenia awizacji do wszystkich kanałów powiadomień. Działa po zatwierdzeniu
 * transakcji i poza ścieżką żądania: niedostępny Redis/SMTP nie cofa rezerwacji – błąd trafia do logu.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private subscription: Subscription | null = null;

  constructor(
    private readonly events: DomainEvents,
    @Inject(NOTIFICATION_CHANNELS) private readonly channels: NotificationChannel[],
  ) {}

  onModuleInit(): void {
    this.subscription = this.events.appointmentChanges.subscribe((event) => {
      void this.dispatch(event);
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  async dispatch(event: AppointmentChangedEvent): Promise<void> {
    await Promise.all(
      this.channels.map(async (channel) => {
        try {
          await channel.handle(event);
        } catch (error) {
          this.logger.error(
            `Kanał ${channel.name}: nie udało się obsłużyć ${event.change} ${event.appointmentId}: ${String(error)}`,
          );
        }
      }),
    );
  }
}
