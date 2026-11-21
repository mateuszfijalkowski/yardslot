import type { AppointmentChangedEvent } from '../../events/domain-events.js';

/**
 * Punkt rozszerzenia: kanał powiadomień o zmianach awizacji.
 * Obecnie e-mail; kolejne kanały (SMS, push, webhook do systemu przewoźnika) to nowe
 * implementacje tego interfejsu zarejestrowane pod `NOTIFICATION_CHANNELS` – bez zmian w logice awizacji.
 */
export interface NotificationChannel {
  readonly name: string;
  handle(event: AppointmentChangedEvent): Promise<void>;
}

export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');
