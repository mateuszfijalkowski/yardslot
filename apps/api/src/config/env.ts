import { z } from 'zod';

/**
 * Schemat zmiennych środowiskowych. Aplikacja nie wystartuje z niepoprawną konfiguracją
 * (fail fast) – lepsze to niż błąd w połowie obsługi żądania.
 *
 * Wszystko, co zależy od środowiska (porty, URL-e, sekrety, SMTP), jest tutaj.
 * Reguły placu (godziny, limity) NIE są tu – to dane w bazie edytowane przez admina.
 */
const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** Origin front-endu – jedyny dopuszczony przez CORS. */
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  APP_VERSION: z.string().default('dev'),
  /** Poziom logów pino (`silent` w testach). */
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Czytelne logi w terminalu (pino-pretty, tylko poza produkcją); inaczej JSON. */
  LOG_PRETTY: booleanFromString.default(false),

  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: booleanFromString.default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().min(3),
  /**
   * Adres front-endu w linkach z maili (awizacja w panelu przewoźnika). Puste = WEB_ORIGIN.
   * Inny niż WEB_ORIGIN np. gdy front stoi za domeną publiczną, a CORS dotyczy adresu wewnętrznego.
   */
  PUBLIC_WEB_URL: z.preprocess((v) => (v === '' ? undefined : v), z.url().optional()),

  // --- Kolejki (BullMQ na Redis, ADR 0012) ---
  /**
   * Czy ten proces uruchamia workery kolejek (wysyłka maili, przypomnienia, zadania cykliczne).
   * Domyślnie tak; przy skalowaniu można mieć instancje API bez workerów i osobne z workerami.
   */
  QUEUE_WORKERS_ENABLED: booleanFromString.default(true),
  /** Ile maili wysyłać równolegle w jednym procesie. */
  MAIL_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  /** Ile sekund trzymać wynik statystyk w Redisie (0 = bez cache, np. w testach). */
  STATS_CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(3600).default(60),

  // --- Uwierzytelnianie (ADR 0009) ---
  /** Sekret HMAC do podpisu access tokenów (JWT HS256) i tokenów CSRF. Min. 32 znaki. */
  JWT_ACCESS_SECRET: z.string().min(32, { message: 'Sekret musi mieć co najmniej 32 znaki.' }),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  /** Bezczynność, po której sesja wygasa (przesuwana przy każdym odświeżeniu). */
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  /** Bezwzględny limit życia sesji – potem trzeba zalogować się ponownie. */
  SESSION_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  AUTH_MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(20).default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  /** Atrybut `Secure` ciasteczek. Domyślnie włączony w produkcji. */
  COOKIE_SECURE: z.preprocess((v) => (v === '' ? undefined : v), booleanFromString.optional()),
  /**
   * Express `trust proxy` – liczba zaufanych proxy przed API (nginx w profilu `full` = 1).
   * Potrzebne, żeby rate limit i log audytu widziały prawdziwy adres IP klienta.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
});

export type Env = z.infer<typeof envSchema>;

/** Używane przez `ConfigModule.forRoot({ validate })`. Rzuca czytelny błąd z listą pól. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Niepoprawna konfiguracja środowiska (sprawdź plik .env, wzór w .env.example):\n${fields}`,
    );
  }
  return result.data;
}
