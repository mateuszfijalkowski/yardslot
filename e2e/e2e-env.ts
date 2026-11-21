/**
 * Środowisko testów E2E – wartości wyłącznie testowe (bez sekretów). Nadpisują `.env`.
 * Inne dane dostępowe do PostgreSQL: ustaw E2E_DATABASE_URL.
 */
export const E2E_API_PORT = 3100;
export const E2E_WEB_PORT = 5180;

/** API Mailpit (podgląd maili wysłanych przez kolejkę) – lokalnie z docker compose, w CI usługa. */
export const MAILPIT_URL = process.env['E2E_MAILPIT_URL'] ?? 'http://localhost:8025';

/** Hasło kont demo w bazie E2E (seed). */
export const DEMO_PASSWORD = 'Demo-haslo-2026!';

export const E2E_ENV = {
  NODE_ENV: 'development',
  API_PORT: String(E2E_API_PORT),
  WEB_PORT: String(E2E_WEB_PORT),
  WEB_ORIGIN: `http://localhost:${E2E_WEB_PORT}`,
  DATABASE_URL:
    process.env['E2E_DATABASE_URL'] ??
    'postgresql://yardslot:yardslot_dev_only@localhost:5432/yardslot_e2e?schema=public',
  REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379/2',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'YardSlot <no-reply@yardslot.test>',
  // Worker kolejki maili w procesie API – test mail.spec.ts sprawdza maile w Mailpit.
  QUEUE_WORKERS_ENABLED: 'true',
  JWT_ACCESS_SECRET: 'e2e-only-secret-not-for-production-0123456789',
  SEED_DEMO_DATA: 'true',
  SEED_DEMO_PASSWORD: DEMO_PASSWORD,
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
} as const;

/**
 * API w trybie `test`: limit żądań (10 rezerwacji/min z IP) wyłączony – wiele rezerwacji testowych
 * z jednego adresu. Sam limit sprawdzają testy e2e API (`apps/api/test/auth.e2e-spec.ts`).
 */
export const E2E_API_ENV = { ...E2E_ENV, NODE_ENV: 'test' } as const;
