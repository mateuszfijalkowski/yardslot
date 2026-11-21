import { VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { z } from 'zod';
import type { Env } from './config/env.js';
import { ACCESS_COOKIE, CSRF_HEADER } from './modules/auth/cookies.js';

export const API_PREFIX = 'api';
export const SWAGGER_PATH = `${API_PREFIX}/docs`;
/** Limit rozmiaru body JSON – największe żądanie (awizacja z 50 VIN-ami) to ~3 kB. */
export const JSON_BODY_LIMIT = '64kb';

// Domyślne komunikaty zod po polsku (własne komunikaty mają schematy w @yardslot/shared).
z.config(z.locales.pl());

/**
 * Konfiguracja aplikacji wspólna dla `main.ts` i testów e2e,
 * żeby testy sprawdzały dokładnie to, co działa w produkcji.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser());
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  app.setGlobalPrefix(API_PREFIX);
  // Endpointy biznesowe: /api/v1/...; health jest VERSION_NEUTRAL (/api/health).
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: config.get('WEB_ORIGIN', { infer: true }), credentials: true });
  app.enableShutdownHooks();
}

export function createOpenApiDocument(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('YardSlot API')
      .setDescription(
        'REST API systemu awizacji przewoźników na plac postojowy.\n\n' +
          '**Uwierzytelnianie:** `POST /api/v1/auth/login` ustawia ciasteczka httpOnly. ' +
          'Żądania zmieniające stan (POST/PATCH/DELETE) w zalogowanej sesji wymagają nagłówka ' +
          '`X-CSRF-Token` z wartością ciasteczka `ys_csrf`.\n\n' +
          '**Błędy:** `{ statusCode, code, message, details? }` – 422 walidacja, 409 konflikt terminu.',
      )
      .setVersion(config.get('APP_VERSION', { infer: true }))
      .addCookieAuth(ACCESS_COOKIE)
      .addApiKey({ type: 'apiKey', in: 'header', name: CSRF_HEADER }, 'csrf')
      .build(),
  );
  return cleanupOpenApiDoc(document);
}

export function setupSwagger(app: NestExpressApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, createOpenApiDocument(app), {
    swaggerOptions: { withCredentials: true, persistAuthorization: true },
  });
}
