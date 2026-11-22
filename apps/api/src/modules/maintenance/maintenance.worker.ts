import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import type { Env } from '../../config/env.js';
import { redisConnection } from '../queue/redis-connection.js';
import { MaintenanceService } from './maintenance.service.js';

export const MAINTENANCE_QUEUE_NAME = 'maintenance';

/**
 * Harmonogram zadań cyklicznych (BullMQ job schedulers – bez osobnej biblioteki cron).
 * Kadencja to parametr techniczny; progi biznesowe (no-show, retencja danych) są regułami placu w bazie.
 */
export const MAINTENANCE_SCHEDULE = {
  'no-show-sweep': { every: 5 * 60_000 },
  'reminder-sweep': { every: 15 * 60_000 },
  'anonymize-personal-data': { pattern: '0 3 * * *', tz: 'Europe/Warsaw' },
  'ocp-warnings': { pattern: '0 7 * * *', tz: 'Europe/Warsaw' },
} as const;
type MaintenanceJob = keyof typeof MAINTENANCE_SCHEDULE;

/** Rejestruje harmonogram i przetwarza zadania (tylko gdy `QUEUE_WORKERS_ENABLED=true`). */
@Injectable()
export class MaintenanceWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MaintenanceWorker.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('QUEUE_WORKERS_ENABLED', { infer: true })) return;
    const url = this.config.get('REDIS_URL', { infer: true });
    this.queue = new Queue(MAINTENANCE_QUEUE_NAME, {
      connection: redisConnection(url),
      defaultJobOptions: { removeOnComplete: 50, removeOnFail: 200, attempts: 3 },
    });
    // upsert: wiele instancji API rejestruje ten sam harmonogram bez duplikatów.
    for (const [name, repeat] of Object.entries(MAINTENANCE_SCHEDULE)) {
      await this.queue.upsertJobScheduler(name, repeat, { name });
    }
    this.worker = new Worker(
      MAINTENANCE_QUEUE_NAME,
      (job) => this.run(job.name as MaintenanceJob),
      {
        connection: redisConnection(url),
        concurrency: 1,
      },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.warn(`Zadanie ${job?.name} nieudane: ${error.message}`),
    );
    this.logger.log('Harmonogram zadań cyklicznych uruchomiony.');
  }

  run(name: MaintenanceJob): Promise<number> {
    switch (name) {
      case 'no-show-sweep':
        return this.maintenance.runNoShowSweep();
      case 'reminder-sweep':
        return this.maintenance.runReminderSweep();
      case 'anonymize-personal-data':
        return this.maintenance.runAnonymization();
      case 'ocp-warnings':
        return this.maintenance.runOcpWarnings();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
