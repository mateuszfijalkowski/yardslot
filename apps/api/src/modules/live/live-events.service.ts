import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { filter, map, type Observable, Subject, type Subscription } from 'rxjs';
import type { Env } from '../../config/env.js';
import {
  type AppointmentChangedEvent,
  type AvailabilityChangedEvent,
  DomainEvents,
} from '../events/domain-events.js';

export const LIVE_CHANNEL = 'yardslot:live';

/**
 * Wiadomość na żywo (SSE). Celowo bez danych osobowych: klient dostaje tylko informację,
 * CO się zmieniło, i sam odświeża dane przez REST (z kontrolą uprawnień).
 */
export type LiveMessage =
  | {
      channel: 'availability';
      type: 'availability.changed';
      data: { yardId: string; date: string | null };
    }
  | {
      channel: 'staff';
      type: 'appointment.changed';
      data: { appointmentId: string; change: string; status: string; dates: string[] };
    };

/** Zmiany, które wpływają na zajętość dni (kanał dostępności). */
const OCCUPANCY_CHANGES = new Set(['created', 'rescheduled', 'cancelled', 'rejected', 'updated']);

/**
 * Odświeżanie na żywo. Zdarzenia domenowe z dowolnej instancji API trafiają do
 * kanału Redis pub/sub, a każda instancja przekazuje je swoim połączeniom SSE – dzięki temu
 * działa to przy wielu instancjach za load balancerem. Gdy Redis jest niedostępny, wiadomość
 * dostają przynajmniej klienci tej instancji.
 */
@Injectable()
export class LiveEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveEventsService.name);
  private readonly messages = new Subject<LiveMessage>();
  private readonly subscriptions: Subscription[] = [];
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;

  constructor(
    private readonly events: DomainEvents,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    const url = this.config.get('REDIS_URL', { infer: true });
    // Publikacja bez kolejki offline – przy awarii Redisa od razu dostarczenie lokalne.
    this.publisher = new Redis(url, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      lazyConnect: false,
    });
    this.subscriber = new Redis(url, { maxRetriesPerRequest: null });
    for (const client of [this.publisher, this.subscriber]) {
      client.on('error', (error: Error) => this.logger.warn(`Redis (live): ${error.message}`));
    }
    void this.subscriber.subscribe(LIVE_CHANNEL).catch((error: unknown) => {
      this.logger.warn(`Subskrypcja kanału live nieudana: ${String(error)}`);
    });
    this.subscriber.on('message', (_channel: string, raw: string) => {
      try {
        this.messages.next(JSON.parse(raw) as LiveMessage);
      } catch {
        this.logger.warn('Niepoprawna wiadomość w kanale live – pominięta.');
      }
    });

    this.subscriptions.push(
      this.events.appointmentChanges.subscribe((e) =>
        this.fromAppointment(e).forEach((m) => void this.publish(m)),
      ),
      this.events.availabilityChanges.subscribe((e) =>
        this.fromAvailability(e).forEach((m) => void this.publish(m)),
      ),
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.subscriptions.forEach((s) => s.unsubscribe());
    this.messages.complete();
    await Promise.allSettled([this.publisher?.quit(), this.subscriber?.quit()]);
  }

  /** Strumień wiadomości danego kanału (do kontrolera SSE). */
  stream<C extends LiveMessage['channel']>(
    channel: C,
  ): Observable<Extract<LiveMessage, { channel: C }>> {
    return this.messages.pipe(
      filter((m): m is Extract<LiveMessage, { channel: C }> => m.channel === channel),
      map((m) => m),
    );
  }

  async publish(message: LiveMessage): Promise<void> {
    try {
      if (!this.publisher || this.publisher.status !== 'ready') throw new Error('Redis niegotowy');
      await this.publisher.publish(LIVE_CHANNEL, JSON.stringify(message));
    } catch {
      this.messages.next(message);
    }
  }

  private fromAppointment(e: AppointmentChangedEvent): LiveMessage[] {
    const staff: LiveMessage = {
      channel: 'staff',
      type: 'appointment.changed',
      data: {
        appointmentId: e.appointmentId,
        change: e.change,
        status: e.status,
        dates: e.affectedDates,
      },
    };
    if (!OCCUPANCY_CHANGES.has(e.change)) return [staff];
    return [
      staff,
      ...e.affectedDates.map((date): LiveMessage => ({
        channel: 'availability',
        type: 'availability.changed',
        data: { yardId: e.yardId, date },
      })),
    ];
  }

  private fromAvailability(e: AvailabilityChangedEvent): LiveMessage[] {
    const dates = e.dates ?? [null];
    return dates.map((date) => ({
      channel: 'availability',
      type: 'availability.changed',
      data: { yardId: e.yardId, date },
    }));
  }
}
