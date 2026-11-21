import { validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'YardSlot <no-reply@yardslot.test>',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('uzupełnia wartości domyślne i konwertuje typy', () => {
    const env = validateEnv(valid);
    expect(env.API_PORT).toBe(3000);
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.SMTP_SECURE).toBe(false);
    expect(env.NODE_ENV).toBe('development');
    expect(env.ACCESS_TOKEN_TTL_MINUTES).toBe(15);
    expect(env.COOKIE_SECURE).toBeUndefined();
  });

  it('odrzuca brakujące i niepoprawne pola, wymieniając je w komunikacie', () => {
    expect(() =>
      validateEnv({ ...valid, DATABASE_URL: 'mysql://x', SMTP_HOST: undefined }),
    ).toThrow(/DATABASE_URL[\s\S]*SMTP_HOST/);
  });

  it('parsuje flagi logiczne zapisane tekstem', () => {
    expect(validateEnv({ ...valid, SMTP_SECURE: '1' }).SMTP_SECURE).toBe(true);
  });

  it('wymaga sekretu JWT o długości co najmniej 32 znaków', () => {
    expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET: 'za-krotki' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });
});
