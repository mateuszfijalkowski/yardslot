/**
 * Zmienne środowiskowe dla testów API. Nadpisują wartości z `.env`,
 * więc testy nie zależą od lokalnej konfiguracji dewelopera.
 * W CI usługi postgres/redis wystawiają te same porty.
 */
export const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  API_PORT: '0',
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://yardslot:yardslot@localhost:5432/yardslot_test?schema=public',
  REDIS_URL: 'redis://localhost:6379/1',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'YardSlot <no-reply@yardslot.test>',
};
