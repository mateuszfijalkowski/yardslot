import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp, setupSwagger, SWAGGER_PATH } from './app.setup.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Łagodne zamknięcie (SIGTERM w Dockerze): workery kolejek kończą bieżące zadania.
  app.enableShutdownHooks();
  configureApp(app);
  setupSwagger(app);

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);

  const url = await app.getUrl();
  Logger.log(`API: ${url}/api  |  Swagger: ${url}/${SWAGGER_PATH}`, 'Bootstrap');
}

await bootstrap();
