/**
 * Zmienne środowiskowe dla testów API. Nadpisują wartości z `.env`,
 * więc testy nie zależą od lokalnej konfiguracji dewelopera.
 * W CI usługi postgres/redis wystawiają te same porty.
 */
export const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  API_PORT: '0',
  WEB_ORIGIN: 'http://localhost:5173',
  // Domyślnie baza `yardslot_test` z lokalnego docker compose (dane z .env.example).
  // Inne porty/hasła: ustaw TEST_DATABASE_URL / TEST_REDIS_URL.
  DATABASE_URL:
    process.env['TEST_DATABASE_URL'] ??
    'postgresql://yardslot:yardslot_dev_only@localhost:5432/yardslot_test?schema=public',
  REDIS_URL: process.env['TEST_REDIS_URL'] ?? 'redis://localhost:6379/1',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'YardSlot <no-reply@yardslot.test>',
  // Workery kolejek wyłączone – testy podmieniają kolejkę maili na pamięciową (create-test-app).
  QUEUE_WORKERS_ENABLED: 'false',
  // Bez logów żądań w wyniku testów.
  LOG_LEVEL: 'silent',
  // Bez cache statystyk – każdy test resetuje bazę, a klucz cache (zakres dni) by się powtarzał.
  STATS_CACHE_TTL_SECONDS: '0',
  // Wartość wyłącznie testowa.
  JWT_ACCESS_SECRET: 'test-only-secret-not-for-production-0123456789',
  AUTH_MAX_FAILED_LOGINS: '5',
  AUTH_LOCKOUT_MINUTES: '15',
};
