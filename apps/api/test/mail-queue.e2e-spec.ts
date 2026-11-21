import type { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import type { Env } from '../src/config/env.js';
import {
  BullMailQueue,
  MAIL_QUEUE_NAME,
  type MailJob,
} from '../src/modules/notifications/mail/mail-queue.js';
import type { MailProcessor } from '../src/modules/notifications/mail/mail.processor.js';
import { MailWorker } from '../src/modules/notifications/mail/mail.worker.js';
import { testEnv } from './test-env.js';

/** Konfiguracja jak z ConfigService – tylko pola używane przez kolejkę i workera. */
function configStub(overrides: Partial<Record<keyof Env, unknown>> = {}) {
  const values: Partial<Record<keyof Env, unknown>> = {
    REDIS_URL: testEnv['REDIS_URL'],
    QUEUE_WORKERS_ENABLED: true,
    MAIL_CONCURRENCY: 2,
    ...overrides,
  };
  return { get: (key: keyof Env) => values[key] } as unknown as ConfigService<Env, true>;
}

const job = (id: string): MailJob => ({
  type: 'appointment',
  template: 'RECEIVED',
  appointmentId: id,
});

/** Kolejka BullMQ na prawdziwym Redisie (baza testowa nr 1): producent → worker → procesor. */
describe('Kolejka maili – BullMQ + Redis (e2e)', () => {
  let admin: Queue;

  beforeAll(async () => {
    admin = new Queue(MAIL_QUEUE_NAME, { connection: { url: testEnv['REDIS_URL']! } });
    await admin.obliterate({ force: true });
  });

  afterAll(async () => {
    await admin.obliterate({ force: true });
    await admin.close();
  });

  it('zadanie trafia do workera; nieudana próba jest ponawiana', async () => {
    const processed: string[] = [];
    let failOnce = true;
    const processor = {
      process: (data: MailJob) => {
        if (data.type === 'appointment' && data.appointmentId === 'retry' && failOnce) {
          failOnce = false;
          return Promise.reject(new Error('SMTP chwilowo niedostępny'));
        }
        processed.push(data.type === 'appointment' ? data.appointmentId : data.type);
        return Promise.resolve('sent' as const);
      },
    } as unknown as MailProcessor;

    const queue = new BullMailQueue(configStub());
    const worker = new MailWorker(processor, configStub());
    worker.onApplicationBootstrap();
    try {
      await queue.enqueue(job('a'));
      // Ponowienie po 30 s byłoby za długie na test – nadpisujemy backoff dla tego zadania.
      await admin.add('appointment.RECEIVED', job('retry'), {
        attempts: 2,
        backoff: { type: 'fixed', delay: 50 },
      });
      await expect.poll(() => processed.sort(), { timeout: 10_000 }).toEqual(['a', 'retry']);
    } finally {
      await worker.onApplicationShutdown();
      await queue.onModuleDestroy();
    }
  });

  it('zaplanowane (opóźnione) zadanie można usunąć po jobId – np. przypomnienie po anulowaniu', async () => {
    const queue = new BullMailQueue(configStub());
    try {
      await queue.enqueue(job('later'), { delayMs: 60 * 60_000, jobId: 'reminder-later' });
      expect(await admin.getJob('reminder-later')).toBeDefined();
      await queue.remove('reminder-later');
      expect(await admin.getJob('reminder-later')).toBeUndefined();
    } finally {
      await queue.onModuleDestroy();
    }
  });
});
