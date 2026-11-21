import { type INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import type { Env } from './config/env.js';

export const API_PREFIX = 'api';
export const SWAGGER_PATH = `${API_PREFIX}/docs`;

/**
 * Konfiguracja aplikacji wspólna dla `main.ts` i testów e2e,
 * żeby testy sprawdzały dokładnie to, co działa w produkcji.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.setGlobalPrefix(API_PREFIX);
  // Endpointy biznesowe: /api/v1/...; health jest VERSION_NEUTRAL (/api/health).
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: config.get('WEB_ORIGIN', { infer: true }), credentials: true });
  app.enableShutdownHooks();
}

export function createOpenApiDocument(app: INestApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('YardSlot API')
      .setDescription('REST API systemu awizacji przewoźników na plac postojowy.')
      .setVersion(config.get('APP_VERSION', { infer: true }))
      .build(),
  );
  return cleanupOpenApiDoc(document);
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, createOpenApiDocument(app));
}
