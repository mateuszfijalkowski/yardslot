import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { AppointmentStatus } from '@yardslot/shared';
import { type Observable, Subject } from 'rxjs';

/** Co się stało z awizacją – zdarzenie ogłaszane PO zatwierdzeniu transakcji. */
export const AppointmentChange = {
  CREATED: 'created',
  UPDATED: 'updated',
  RESCHEDULED: 'rescheduled',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  CHECKED_IN: 'checked_in',
  CHECKED_OUT: 'checked_out',
  NO_SHOW: 'no_show',
} as const;
export type AppointmentChange = (typeof AppointmentChange)[keyof typeof AppointmentChange];

export type ChangeActor = 'STAFF' | 'CARRIER' | 'GUEST' | 'SYSTEM';

/**
 * Zdarzenie domenowe awizacji. Bez danych osobowych – odbiorcy (maile, SSE) sami doczytują
 * aktualny stan z bazy; tu są tylko identyfikatory i to, czego nie da się później odtworzyć.
 */
export interface AppointmentChangedEvent {
  change: AppointmentChange;
  appointmentId: string;
  yardId: string;
  status: AppointmentStatus;
  actor: ChangeActor;
  /** Dni (yyyy-MM-dd w strefie placu), których dostępność mogła się zmienić. */
  affectedDates: string[];
  /** Powód odrzucenia / anulowania (trafia do maila). */
  reason?: string | null;
  /** Poprzedni start przy zmianie terminu (ISO) – do treści maila. */
  previousStartAt?: string;
}

/** Zmiana konfiguracji placu wpływająca na dostępność (blokada, godziny, reguły). */
export interface AvailabilityChangedEvent {
  yardId: string;
  /** Dni (yyyy-MM-dd) albo `null` = mogła się zmienić dostępność wszystkich dni. */
  dates: string[] | null;
}

/**
 * Szyna zdarzeń w procesie (rxjs Subject). Rozdziela logikę awizacji od skutków ubocznych:
 * powiadomień, przypomnień i odświeżania na żywo. Błąd odbiorcy nie wpływa na żądanie.
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly appointments = new Subject<AppointmentChangedEvent>();
  private readonly availability = new Subject<AvailabilityChangedEvent>();

  get appointmentChanges(): Observable<AppointmentChangedEvent> {
    return this.appointments.asObservable();
  }

  get availabilityChanges(): Observable<AvailabilityChangedEvent> {
    return this.availability.asObservable();
  }

  publishAvailability(event: AvailabilityChangedEvent): void {
    try {
      this.availability.next(event);
    } catch (error) {
      this.logger.error(`Błąd odbiorcy zmiany dostępności: ${String(error)}`);
    }
  }

  publish(event: AppointmentChangedEvent): void {
    try {
      this.appointments.next(event);
    } catch (error) {
      this.logger.error(`Błąd odbiorcy zdarzenia ${event.change}: ${String(error)}`);
    }
  }
}

@Global()
@Module({ providers: [DomainEvents], exports: [DomainEvents] })
export class DomainEventsModule {}
