import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';
import type { Env } from '../../../config/env.js';
import { redisConnection } from '../../queue/redis-connection.js';
import { MAIL_QUEUE_NAME, type MailJob } from './mail-queue.js';
import { MailProcessor, type MailResult } from './mail.processor.js';

/** Worker kolejki maili (uruchamiany, gdy `QUEUE_WORKERS_ENABLED=true`). */
@Injectable()
export class MailWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MailWorker.name);
  private worker: Worker<MailJob, MailResult> | null = null;

  constructor(
    private readonly processor: MailProcessor,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('QUEUE_WORKERS_ENABLED', { infer: true })) return;
    this.worker = new Worker<MailJob, MailResult>(
      MAIL_QUEUE_NAME,
      (job) => this.processor.process(job.data),
      {
        connection: redisConnection(this.config.get('REDIS_URL', { infer: true })),
        concurrency: this.config.get('MAIL_CONCURRENCY', { infer: true }),
      },
    );
    this.worker.on('failed', (job, error) => {
      const attempts = job?.opts.attempts ?? 1;
      this.logger.warn(
        `Mail ${job?.name} (${job?.id}) – próba ${job?.attemptsMade}/${attempts} nieudana: ${error.message}`,
      );
    });
    this.worker.on('error', (error) => this.logger.error(`Worker maili: ${error.message}`));
    this.logger.log('Worker kolejki maili uruchomiony.');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
