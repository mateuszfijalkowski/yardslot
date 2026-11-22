import type { NestExpressApplication } from '@nestjs/platform-express';
import http from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs, type Session } from './auth-helpers.js';
import { bookAs, type CarrierSession, carrierSession } from './booking-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

interface SseEvent {
  event: string;
  data: unknown;
}

/** Nagłówek Cookie z sesji testowej (EventSource w przeglądarce wysyła ciasteczka sam). */
const cookieOf = (session: Session) =>
  Object.values(session.cookies)
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');

/** Otwiera strumień SSE i zbiera zdarzenia (do zamknięcia przez `close()`). */
function openSse(url: string, cookie?: string) {
  const events: SseEvent[] = [];
  let status = 0;
  let buffer = '';
  const req = http.get(
    url,
    { headers: { Accept: 'text/event-stream', ...(cookie && { Cookie: cookie }) } },
    (res) => {
      status = res.statusCode ?? 0;
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        let index: number;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1] ?? 'message';
          const data = /^data: (.*)$/m.exec(block)?.[1];
          events.push({ event, data: data ? (JSON.parse(data) as unknown) : null });
        }
      });
    },
  );
  req.on('error', () => undefined);
  return { events, status: () => status, close: () => req.destroy() };
}

describe('SSE, eksport CSV, log audytu (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let base: string;
  let yardId: string;
  let carrier: CarrierSession;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost');
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id;
    carrier = await carrierSession(app, prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const book = (startAt: Date, session: CarrierSession = carrier) =>
    bookAs(session, startAt, { documentNumber: 'WZ/LIVE/1' }).expect(201);

  describe('SSE', () => {
    it('kanał dostępności: bez logowania 401; „ready”, potem zmiana dnia po rezerwacji – bez danych osobowych', async () => {
      const anonymous = openSse(`${base}/api/v1/availability/events`);
      await expect.poll(() => anonymous.status()).toBe(401);
      anonymous.close();

      const sse = openSse(`${base}/api/v1/availability/events`, cookieOf(carrier));
      try {
        await expect.poll(() => sse.events.map((e) => e.event)).toContain('ready');
        const day = localDay(3);
        await book(at(day, '10:00'));
        await expect
          .poll(() => sse.events.find((e) => e.event === 'availability.changed')?.data)
          .toEqual({ yardId, date: day });
        expect(JSON.stringify(sse.events)).not.toContain(carrier.user.email);
      } finally {
        sse.close();
      }
    });

    it('kanał personelu: bez logowania 401; zalogowany dostaje zmiany awizacji', async () => {
      const anonymous = openSse(`${base}/api/v1/staff/events`);
      await expect.poll(() => anonymous.status()).toBe(401);
      anonymous.close();

      const gate = await loginAs(app, prisma, 'GATE');
      const sse = openSse(`${base}/api/v1/staff/events`, cookieOf(gate));
      try {
        await expect.poll(() => sse.events.map((e) => e.event)).toContain('ready');
        const created = await book(at(localDay(3), '11:00'));
        await expect
          .poll(() => sse.events.find((e) => e.event === 'appointment.changed')?.data)
          .toMatchObject({ appointmentId: created.body.id, change: 'created' });
      } finally {
        sse.close();
      }
    });

    it('nowa blokada → zmiana dostępności objętych dni', async () => {
      const sse = openSse(`${base}/api/v1/availability/events`, cookieOf(carrier));
      try {
        await expect.poll(() => sse.events.length).toBeGreaterThan(0);
        const admin = await loginAs(app, prisma, 'ADMIN');
        const day = localDay(4);
        await admin.agent
          .post(`/api/v1/admin/yards/${yardId}/closures`)
          .set('X-CSRF-Token', admin.csrf)
          .send({
            startsAt: at(day, '10:00').toISOString(),
            endsAt: at(day, '12:00').toISOString(),
            reason: 'Przegląd bramy',
          })
          .expect(201);
        await expect
          .poll(() =>
            sse.events.filter((e) => e.event === 'availability.changed').map((e) => e.data),
          )
          .toContainEqual({ yardId, date: day });
      } finally {
        sse.close();
      }
    });
  });

  describe('eksport CSV', () => {
    it('filtry jak w liście, BOM + średnik, neutralizacja formuł, wpis w audycie', async () => {
      // Nazwa firmy z formułą – eksport nie może jej wykonać w arkuszu (CSV injection).
      const formula = await carrierSession(
        app,
        prisma,
        await createCarrierCompany(prisma, { name: '=HYPERLINK("http://example.com")' }),
      );
      await book(at(localDay(3), '10:00'), formula);
      await book(at(localDay(5), '10:00'));
      const dispatcher = await loginAs(app, prisma, 'DISPATCHER');

      const res = await dispatcher.agent
        .get('/api/v1/appointments/export.csv')
        .query({ from: localDay(3), to: localDay(3) })
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(/awizacje-\d{4}-\d{2}-\d{2}\.csv/);
      const lines = res.text.split('\r\n').filter(Boolean);
      expect(lines[0]!.startsWith(`${String.fromCharCode(0xfeff)}Numer;Status;Typ;Start`)).toBe(
        true,
      );
      expect(lines).toHaveLength(2); // nagłówek + 1 awizacja z filtra dat
      expect(lines[1]).toContain(`"'=HYPERLINK(""http://example.com"")"`);
      expect(lines[1]).toContain('Potwierdzona;Dostawa');

      const audit = await prisma.auditLog.findFirst({ where: { action: 'appointment.exported' } });
      expect(audit?.metadata).toMatchObject({ count: 1 });
    });

    it('ochrona nie ma eksportu (403)', async () => {
      const gate = await loginAs(app, prisma, 'GATE');
      await gate.agent.get('/api/v1/appointments/export.csv').expect(403);
    });
  });

  describe('log audytu', () => {
    it('admin: najnowsze najpierw, filtr prefiksu akcji, lista akcji; inni – 403', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'nikt@example.com', password: 'zle-haslo-123456' })
        .expect(401);

      const all = await admin.agent.get('/api/v1/admin/audit-log').expect(200);
      expect(all.body.total).toBeGreaterThanOrEqual(2);
      const times = all.body.items.map((i: { createdAt: string }) => i.createdAt);
      expect([...times].sort().reverse()).toEqual(times);

      const auth = await admin.agent.get('/api/v1/admin/audit-log?action=auth.*').expect(200);
      expect(auth.body.items.every((i: { action: string }) => i.action.startsWith('auth.'))).toBe(
        true,
      );
      const success = auth.body.items.find(
        (i: { action: string }) => i.action === 'auth.login.succeeded',
      );
      expect(success.actor).toMatchObject({ id: admin.user.id });

      const actions = await admin.agent.get('/api/v1/admin/audit-log/actions').expect(200);
      expect(actions.body).toEqual(expect.arrayContaining(['auth.login.succeeded']));

      const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
      await dispatcher.agent.get('/api/v1/admin/audit-log').expect(403);
    });
  });
});
