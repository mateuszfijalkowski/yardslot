import type { ConnectionOptions } from 'bullmq';

/**
 * Opcje połączenia BullMQ z Redisem (`REDIS_URL`).
 * - worker: `maxRetriesPerRequest: null` – blokujące komendy czekają, aż Redis wróci,
 * - producent (żądanie HTTP): bez kolejki offline – przy niedostępnym Redisie błąd od razu,
 *   zamiast wiszącego żądania.
 */
export function redisConnection(
  url: string,
  options: { producer?: boolean } = {},
): ConnectionOptions {
  return options.producer
    ? { url, enableOfflineQueue: false, maxRetriesPerRequest: 1 }
    : { url, maxRetriesPerRequest: null };
}
