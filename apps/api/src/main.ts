import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp, setupSwagger, SWAGGER_PATH } from './app.setup.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  // Logi startu buforowane do chwili podpięcia loggera pino (jeden format od pierwszej linii).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  // Łagodne zamknięcie (SIGTERM w Dockerze): workery kolejek kończą bieżące zadania.
  app.enableShutdownHooks();
  configureApp(app);
  setupSwagger(app);

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);

  const url = await app.getUrl();
  app.get(Logger).log(`API: ${url}/api  |  Swagger: ${url}/${SWAGGER_PATH}`, 'Bootstrap');
}

await bootstrap();
