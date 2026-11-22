import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../../config/env.js';

/**
 * Krótki cache wyników statystyk w Redisie. Wspólny dla wszystkich instancji API.
 * Awaria Redisa nie psuje panelu – wtedy statystyki liczą się przy każdym żądaniu.
 */
@Injectable()
export class StatsCache implements OnModuleDestroy {
  private readonly logger = new Logger(StatsCache.name);
  private readonly ttlSeconds: number;
  private readonly client: Redis | null;

  constructor(config: ConfigService<Env, true>) {
    this.ttlSeconds = config.get('STATS_CACHE_TTL_SECONDS', { infer: true });
    this.client =
      this.ttlSeconds > 0
        ? new Redis(config.get('REDIS_URL', { infer: true }), {
            // Bez kolejki offline – przy niedostępnym Redisie od razu liczymy bez cache.
            enableOfflineQueue: false,
            maxRetriesPerRequest: 1,
          })
        : null;
    this.client?.on('error', (error: Error) =>
      this.logger.warn(`Redis (cache statystyk): ${error.message}`),
    );
  }

  /** Czy połączenie z Redisem jest gotowe (przed nim i po jego utracie – liczenie bez cache). */
  get connected(): boolean {
    return this.client?.status === 'ready';
  }

  /** Wynik z cache albo policzony przez `compute` (i zapisany na `ttlSeconds`). */
  async getOrCompute<T>(key: string, compute: () => Promise<T>): Promise<T> {
    if (!this.client || !this.connected) return compute();
    const cacheKey = `yardslot:stats:${key}`;
    try {
      const cached = await this.client.get(cacheKey);
      if (cached) return JSON.parse(cached) as T;
    } catch {
      // Redis niedostępny – liczymy bez cache.
    }
    const value = await compute();
    try {
      await this.client.set(cacheKey, JSON.stringify(value), 'EX', this.ttlSeconds);
    } catch {
      // Brak zapisu w cache nie jest błędem żądania.
    }
    return value;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit().catch(() => undefined);
  }
}
