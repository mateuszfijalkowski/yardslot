import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type JobsOptions, Queue } from 'bullmq';
import type { Env } from '../../../config/env.js';
import { redisConnection } from '../../queue/redis-connection.js';

export const MAIL_QUEUE_NAME = 'mail';

/** Rodzaje maili o awizacji. */
export const AppointmentMailTemplate = {
  RECEIVED: 'RECEIVED',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  RESCHEDULED: 'RESCHEDULED',
  CANCELLED: 'CANCELLED',
  REMINDER: 'REMINDER',
} as const;
export type AppointmentMailTemplate =
  (typeof AppointmentMailTemplate)[keyof typeof AppointmentMailTemplate];

/**
 * Zadanie w kolejce maili. Celowo bez danych osobowych i bez tokenów: worker w chwili wysyłki
 * doczytuje aktualny stan awizacji i buduje treść z linkiem do panelu (ADR 0012, 0015).
 */
export type MailJob =
  | {
      type: 'appointment';
      template: AppointmentMailTemplate;
      appointmentId: string;
      reason?: string | null;
      previousStartAt?: string;
    }
  | { type: 'ocp-expiring'; companyIds: string[] };

export interface EnqueueOptions {
  /** Opóźnienie (np. przypomnienie 24 h przed przyjazdem). */
  delayMs?: number;
  /** Własny identyfikator (bez dwukropka – BullMQ go zabrania), np. `reminder-<id>` – pozwala usunąć lub zastąpić zadanie. */
  jobId?: string;
  /** Z `jobId`: nie zastępuj istniejącego zadania (sweeper) – domyślnie zastępuje (przeplanowanie). */
  keepExisting?: boolean;
}

/** Producent zadań mailowych. Abstrakcja – testy używają kolejki w pamięci. */
export abstract class MailQueue {
  abstract enqueue(job: MailJob, options?: EnqueueOptions): Promise<void>;
  /** Usuwa zaplanowane (jeszcze niewykonane) zadanie, np. przypomnienie po anulowaniu. */
  abstract remove(jobId: string): Promise<void>;
}

/** Ponawianie z wykładniczym odstępem: 30 s, 1, 2, 4, 8 min… (łącznie 6 prób). */
export const MAIL_JOB_DEFAULTS: JobsOptions = {
  attempts: 6,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

@Injectable()
export class BullMailQueue extends MailQueue implements OnModuleDestroy {
  private readonly logger = new Logger(BullMailQueue.name);
  private readonly queue: Queue<MailJob>;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.queue = new Queue<MailJob>(MAIL_QUEUE_NAME, {
      // Producent nie czeka na Redis w nieskończoność – błąd od razu (żądanie HTTP i tak się udało).
      connection: redisConnection(config.get('REDIS_URL', { infer: true }), { producer: true }),
      defaultJobOptions: MAIL_JOB_DEFAULTS,
    });
    this.queue.on('error', (error) => this.logger.warn(`Kolejka maili: ${error.message}`));
  }

  async enqueue(job: MailJob, options: EnqueueOptions = {}): Promise<void> {
    const name = job.type === 'appointment' ? `appointment.${job.template}` : job.type;
    if (options.jobId && !options.keepExisting) {
      // Zastąpienie wcześniej zaplanowanego zadania o tym samym id (np. przypomnienie po zmianie terminu).
      await this.remove(options.jobId);
    }
    await this.queue.add(name, job, {
      ...(options.delayMs !== undefined && { delay: Math.max(0, options.delayMs) }),
      ...(options.jobId && { jobId: options.jobId }),
    });
  }

  async remove(jobId: string): Promise<void> {
    await this.queue.remove(jobId);
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
