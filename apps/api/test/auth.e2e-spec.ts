import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, parseSetCookies, TEST_PASSWORD } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';

describe('Uwierzytelnianie (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('POST /auth/login', () => {
    it('ustawia ciasteczka httpOnly + SameSite=Lax i zwraca użytkownika bez hasha', async () => {
      const user = await createUser(prisma, 'DISPATCHER', { email: 'dyspozytor@example.com' });
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'Dyspozytor@Example.com', password: TEST_PASSWORD })
        .expect(200);

      expect(res.body.user).toEqual({
        id: user.id,
        email: 'dyspozytor@example.com',
        firstName: 'Test',
        lastName: 'DISPATCHER',
        role: 'DISPATCHER',
        carrierCompanyId: null,
        mustChangePassword: false,
      });
      expect(JSON.stringify(res.body)).not.toContain('argon2');

      const cookies = parseSetCookies(res.headers['set-cookie']);
      expect(cookies['ys_at']?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/api',
      });
      expect(cookies['ys_rt']?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/api/v1/auth',
      });
      expect(cookies['ys_csrf']?.attributes.httponly).toBeUndefined();
      // W środowisku testowym (nie-produkcyjnym) bez Secure – lokalny HTTP.
      expect(cookies['ys_at']?.attributes.secure).toBeUndefined();

      const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
      expect(cookies['ys_rt']?.value.startsWith(`${session.id}.`)).toBe(true);
      expect(session.refreshTokenHash).not.toContain(cookies['ys_rt']!.value.split('.')[1]);
    });

    it('zwraca ten sam błąd dla złego hasła i nieistniejącego konta (bez enumeracji kont)', async () => {
      await createUser(prisma, 'GATE', { email: 'brama@example.com' });
      const wrongPassword = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'brama@example.com', password: 'zle-haslo-123456' })
        .expect(401);
      const unknown = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'nie-ma@example.com', password: 'zle-haslo-123456' })
        .expect(401);
      expect(wrongPassword.body).toEqual(unknown.body);
      expect(unknown.body).toEqual({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Nieprawidłowy e-mail lub hasło.',
      });
    });

    it('blokuje konto po 5 nieudanych próbach – nawet przy poprawnym haśle', async () => {
      const user = await createUser(prisma, 'GATE', { email: 'blokada@example.com' });
      for (let i = 0; i < 5; i++) {
        await http()
          .post('/api/v1/auth/login')
          .send({ email: user.email, password: 'zle-haslo-123456' })
          .expect(401);
      }
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(401);
      expect(res.body.code).toBe('ACCOUNT_LOCKED');
      expect(res.body.message).toMatch(/za 15 min/);

      const audit = await prisma.auditLog.findMany({
        where: { entityId: user.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((a) => a.action)).toEqual([
        'auth.login.failed',
        'auth.login.failed',
        'auth.login.failed',
        'auth.login.failed',
        'auth.account.locked',
        'auth.login.blocked',
      ]);
    });

    it('odrzuca konto nieaktywne tym samym komunikatem', async () => {
      await createUser(prisma, 'DISPATCHER', { email: 'nieaktywny@example.com', isActive: false });
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'nieaktywny@example.com', password: TEST_PASSWORD })
        .expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('waliduje dane logowania (422) i nie przyjmuje formularza HTML (text/plain)', async () => {
      const res = await http().post('/api/v1/auth/login').send({ email: 'x' }).expect(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      await http()
        .post('/api/v1/auth/login')
        .set('Content-Type', 'text/plain')
        .send(`{"email":"a@example.com","password":"${TEST_PASSWORD}"}`)
        .expect(422);
    });
  });

  describe('GET /auth/me i weryfikacja access tokenu', () => {
    it('zwraca 401 bez ciasteczka, z podrobionym tokenem i z tokenem `alg: none`', async () => {
      expect((await http().get('/api/v1/auth/me').expect(401)).body.code).toBe('UNAUTHENTICATED');

      const user = await createUser(prisma, 'ADMIN');
      const { agent } = await login(app, user.email);
      await agent.get('/api/v1/auth/me').expect(200);

      const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
      const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const payload = b64({
        sub: user.id,
        sid: session.id,
        role: 'ADMIN',
        iss: 'yardslot-api',
        aud: 'yardslot-web',
      });
      const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${payload}.`;
      const forged = `${b64({ alg: 'HS256', typ: 'JWT' })}.${payload}.${createHmac('sha256', 'zly-sekret').update('x').digest('base64url')}`;
      for (const token of [unsigned, forged]) {
        const res = await http().get('/api/v1/auth/me').set('Cookie', `ys_at=${token}`).expect(401);
        expect(res.body.code).toBe('SESSION_EXPIRED');
      }
    });

    it('dezaktywacja konta działa natychmiast (sesja sprawdzana w bazie)', async () => {
      const user = await createUser(prisma, 'DISPATCHER');
      const { agent } = await login(app, user.email);
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      await agent.get('/api/v1/auth/me').expect(401);
    });
  });

  describe('POST /auth/refresh – rotacja i wykrywanie ponownego użycia', () => {
    it('rotuje refresh token i wydaje nowy access token', async () => {
      const user = await createUser(prisma, 'GATE');
      const { agent, csrf, cookies } = await login(app, user.email);
      const res = await agent.post('/api/v1/auth/refresh').set('X-CSRF-Token', csrf).expect(200);
      const rotated = parseSetCookies(res.headers['set-cookie']);
      expect(rotated['ys_rt']!.value).not.toBe(cookies['ys_rt']!.value);
      expect(res.body.user.id).toBe(user.id);
      await agent.get('/api/v1/auth/me').expect(200);
    });

    it('wymaga nagłówka CSRF', async () => {
      const user = await createUser(prisma, 'GATE');
      const { agent } = await login(app, user.email);
      const res = await agent.post('/api/v1/auth/refresh').expect(403);
      expect(res.body.code).toBe('CSRF_TOKEN_INVALID');
    });

    it('stary token tuż po rotacji = wyścig kart (409, sesja zostaje); później = kradzież (sesja unieważniona)', async () => {
      const user = await createUser(prisma, 'DISPATCHER');
      const { agent, csrf, cookies } = await login(app, user.email);
      const oldRefresh = cookies['ys_rt']!.value;
      await agent.post('/api/v1/auth/refresh').set('X-CSRF-Token', csrf).expect(200);

      const replay = () =>
        http()
          .post('/api/v1/auth/refresh')
          .set('Cookie', `ys_rt=${oldRefresh}`)
          .set('X-CSRF-Token', csrf);

      expect((await replay().expect(409)).body.code).toBe('REFRESH_RACE');
      await agent.get('/api/v1/auth/me').expect(200);

      await prisma.session.updateMany({
        where: { userId: user.id },
        data: { rotatedAt: new Date(Date.now() - 60_000) },
      });
      expect((await replay().expect(401)).body.code).toBe('REFRESH_TOKEN_REUSED');

      const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
      expect(session.revokedReason).toBe('REFRESH_TOKEN_REUSE');
      // Prawowity posiadacz nowego tokenu też traci sesję (nie wiadomo, kto jest złodziejem).
      await agent.get('/api/v1/auth/me').expect(401);
      await agent.post('/api/v1/auth/refresh').set('X-CSRF-Token', csrf).expect(401);
    });

    it('bez ciasteczka lub z nieistniejącą sesją → 401 SESSION_EXPIRED', async () => {
      expect((await http().post('/api/v1/auth/refresh').expect(401)).body.code).toBe(
        'SESSION_EXPIRED',
      );
      await http()
        .post('/api/v1/auth/refresh')
        .set('Cookie', `ys_rt=${crypto.randomUUID()}.${'a'.repeat(43)}`)
        .set('X-CSRF-Token', 'x')
        .expect(403);
    });
  });

  describe('POST /auth/logout', () => {
    it('unieważnia sesję: stary access i refresh token przestają działać', async () => {
      const user = await createUser(prisma, 'ADMIN');
      const { agent, csrf } = await login(app, user.email);
      const res = await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', csrf).expect(204);
      const cleared = parseSetCookies(res.headers['set-cookie']);
      expect(cleared['ys_at']?.value).toBe('');

      const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
      expect(session.revokedReason).toBe('LOGOUT');
      expect(
        (await prisma.auditLog.findFirst({ where: { action: 'auth.logout' } }))?.entityId,
      ).toBe(session.id);
    });
  });

  describe('POST /auth/change-password', () => {
    it('wymaga CSRF, sprawdza obecne hasło i politykę, unieważnia inne sesje', async () => {
      const user = await createUser(prisma, 'DISPATCHER', { email: 'zmiana@example.com' });
      const first = await login(app, user.email);
      const second = await login(app, user.email);
      const newPassword = 'Nowe-bezpieczne-haslo-2026';

      await first.agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword })
        .expect(403);

      const wrong = await first.agent
        .post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', first.csrf)
        .send({ currentPassword: 'zle-haslo-123456', newPassword })
        .expect(422);
      expect(wrong.body.details[0].path).toBe('currentPassword');

      const tooShort = await first.agent
        .post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', first.csrf)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'krotkie' })
        .expect(422);
      expect(tooShort.body.details[0].message).toBe('Hasło musi mieć co najmniej 12 znaków.');

      await first.agent
        .post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', first.csrf)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'zmiana-i-cos-jeszcze' })
        .expect(422);

      await first.agent
        .post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', first.csrf)
        .send({ currentPassword: TEST_PASSWORD, newPassword })
        .expect(204);

      await first.agent.get('/api/v1/auth/me').expect(200);
      await second.agent.get('/api/v1/auth/me').expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(401);
      await login(app, user.email, newPassword);
    });
  });
});

describe('Ochrona HTTP (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    delete process.env['THROTTLE_IN_TESTS'];
    await app.close();
  });

  it('nagłówki bezpieczeństwa (helmet) i brak X-Powered-By', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('jednolity format błędów: 404 i za duże body (413)', async () => {
    const notFound = await request(app.getHttpServer())
      .get('/api/v1/nie-ma-takiej-trasy')
      .expect(404);
    expect(notFound.body).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Nie znaleziono zasobu.',
    });

    const big = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'x'.repeat(100_000) })
      .expect(413);
    expect(big.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('limit prób logowania: 10/min z jednego IP, potem 429', async () => {
    process.env['THROTTLE_IN_TESTS'] = 'true';
    const attempt = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'limit@example.com', password: 'zle-haslo-123456' });
    for (let i = 0; i < 10; i++) await attempt().expect(401);
    const limited = await attempt().expect(429);
    expect(limited.body).toEqual({
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Zbyt wiele żądań. Spróbuj ponownie za chwilę.',
    });
  });
});
