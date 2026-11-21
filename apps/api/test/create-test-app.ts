import type { ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ClockService } from '../src/common/clock/clock.js';
import { MailQueue } from '../src/modules/notifications/mail/mail-queue.js';
import { MailTransport } from '../src/modules/notifications/mail/mail-transport.js';
import { InMemoryMailQueue, RecordingMailTransport } from './fakes.js';

/** Zegar testowy: domyślnie czas rzeczywisty, `set()` zamraża „teraz” (np. dla wjazdu i no-show). */
export class TestClock extends ClockService {
  private fixed: Date | null = null;

  override now(): Date {
    return this.fixed ? new Date(this.fixed) : new Date();
  }

  set(instant: Date | null): void {
    this.fixed = instant;
  }
}

interface TestAppOptions extends ModuleMetadata {
  clock?: TestClock;
  /** Domyślnie nowa kolejka w pamięci – podaj własną, żeby sprawdzać zlecone maile. */
  mailQueue?: InMemoryMailQueue;
  mailTransport?: RecordingMailTransport;
}

/** Buduje aplikację z tą samą konfiguracją co `main.ts` (prefiks, wersjonowanie, CORS, helmet…). */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule, ...(options.imports ?? [])],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  });
  if (options.clock) builder = builder.overrideProvider(ClockService).useValue(options.clock);
  // Bez Redisa i SMTP: kolejka w pamięci, transport nagrywający.
  builder = builder
    .overrideProvider(MailQueue)
    .useValue(options.mailQueue ?? new InMemoryMailQueue())
    .overrideProvider(MailTransport)
    .useValue(options.mailTransport ?? new RecordingMailTransport());
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}
