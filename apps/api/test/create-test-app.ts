import type { ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ClockService } from '../src/common/clock/clock.js';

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
}

/** Buduje aplikację z tą samą konfiguracją co `main.ts` (prefiks, wersjonowanie, CORS, helmet…). */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule, ...(options.imports ?? [])],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  });
  if (options.clock) builder = builder.overrideProvider(ClockService).useValue(options.clock);
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}
