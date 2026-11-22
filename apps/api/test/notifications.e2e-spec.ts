import type { NestExpressApplication } from '@nestjs/platform-express';
import { MailProcessor } from '../src/modules/notifications/mail/mail.processor.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, loginAs, TEST_PASSWORD } from './auth-helpers.js';
import { bookAs, type CarrierSession, carrierSession } from './booking-helpers.js';
import { createTestApp, TestClock } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { flushAsync, InMemoryMailQueue, RecordingMailTransport } from './fakes.js';
import { at, createYard, localDay } from './fixtures.js';

describe('Powiadomienia e-mail (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let carrier: CarrierSession;
  const clock = new TestClock();
  const queue = new InMemoryMailQueue();
  const transport = new RecordingMailTransport();

  beforeAll(async () => {
    app = await createTestApp({ clock, mailQueue: queue, mailTransport: transport });
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    clock.set(null);
    queue.clear();
    transport.clear();
    await resetDatabase(prisma);
    // Plac wymaga zatwierdzenia – pełna ścieżka maili: przyjęte → potwierdzone / odrzucone.
    await createYard(prisma, { requireDispatcherApproval: true });
    carrier = await carrierSession(app, prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  async function book(startAt = at(localDay(3), '10:00'), overrides: Record<string, unknown> = {}) {
    const res = await bookAs(carrier, startAt, { vehicleCount: 2, ...overrides }).expect(201);
    await flushAsync();
    return res.body as { id: string; referenceNumber: string };
  }

  describe('zdarzenia → kolejka maili', () => {
    it('rezerwacja czekająca na dyspozytora → „przyjęte”; zadanie bez danych osobowych', async () => {
      const booking = await book();
      expect(queue.templatesFor(booking.id)).toEqual(['RECEIVED']);
      const serialized = JSON.stringify(queue.jobs);
      expect(serialized).not.toContain(carrier.user.email);
      expect(serialized).not.toContain('contactName');
    });

    it('zatwierdzenie, przełożenie i anulowanie przez dyspozytora → kolejne maile', async () => {
      const booking = await book();
      const { agent, csrf } = await loginAs(app, prisma, 'DISPATCHER');
      const api = (method: 'post' | 'patch', url: string, body: object = {}) =>
        agent[method](`/api/v1/appointments/${booking.id}${url}`)
          .set('X-CSRF-Token', csrf)
          .send(body);

      await api('post', '/approve').expect(200);
      await api('patch', '', { startAt: at(localDay(4), '12:00').toISOString() }).expect(200);
      await api('post', '/cancel', { reason: 'Brak miejsca na placu' }).expect(200);
      await flushAsync();

      expect(queue.templatesFor(booking.id)).toEqual([
        'RECEIVED',
        'CONFIRMED',
        'RESCHEDULED',
        'CANCELLED',
      ]);
      const cancelJob = queue.jobs.at(-1)!.job;
      expect(cancelJob).toMatchObject({ reason: 'Brak miejsca na placu' });
      const reschedule = queue.jobs[2]!.job;
      expect(reschedule).toMatchObject({
        previousStartAt: at(localDay(3), '10:00').toISOString(),
      });
      const saved = await prisma.appointment.findUniqueOrThrow({ where: { id: booking.id } });
      expect(saved.icsSequence).toBe(2); // przełożenie + anulowanie
    });

    it('odrzucenie → mail z powodem', async () => {
      const booking = await book();
      const { agent, csrf } = await loginAs(app, prisma, 'DISPATCHER');
      await agent
        .post(`/api/v1/appointments/${booking.id}/reject`)
        .set('X-CSRF-Token', csrf)
        .send({ reason: 'Niekompletne dane dokumentu' })
        .expect(200);
      await flushAsync();
      expect(queue.jobs.at(-1)!.job).toMatchObject({
        template: 'REJECTED',
        reason: 'Niekompletne dane dokumentu',
      });
    });
  });

  describe('worker maili (MailProcessor)', () => {
    it('potwierdzenie: QR osadzony, .ics w załączniku, link do awizacji w panelu', async () => {
      const booking = await book();
      await prisma.appointment.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });

      const result = await app
        .get(MailProcessor)
        .process({ type: 'appointment', template: 'CONFIRMED', appointmentId: booking.id });
      expect(result).toBe('sent');

      const mail = transport.sent.at(-1)!;
      expect(mail.to).toBe(carrier.user.email);
      expect(mail.subject).toBe(`Awizacja ${booking.referenceNumber} potwierdzona`);
      expect(mail.html).toContain('src="cid:qr-check-in"');
      expect(mail.text).toContain('Kod wjazdu');
      const qr = mail.attachments!.find((a) => a.cid === 'qr-check-in')!;
      expect(qr.contentType).toBe('image/png');
      expect((qr.content as Buffer).subarray(1, 4).toString()).toBe('PNG');
      const ics = mail.attachments!.find((a) => a.filename.endsWith('.ics'))!;
      expect(String(ics.content)).toContain(`UID:${booking.id}@yardslot`);
      // Link prowadzi do panelu (wymaga logowania) – mail nie zawiera żadnego tokenu dostępu.
      expect(mail.text).toContain(`/przewoznik?awizacja=${booking.id}`);
      expect(String(ics.content)).not.toContain('/przewoznik');
    });

    it('pomija mail, gdy awizacja zmieniła stan (np. potwierdzenie po anulowaniu)', async () => {
      const booking = await book();
      await prisma.appointment.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } });
      const result = await app
        .get(MailProcessor)
        .process({ type: 'appointment', template: 'CONFIRMED', appointmentId: booking.id });
      expect(result).toBe('skipped');
      expect(transport.sent).toHaveLength(0);
    });

    it('treść jest escapowana (HTML z danych użytkownika nie trafia do maila)', async () => {
      const booking = await book();
      await prisma.appointment.update({
        where: { id: booking.id },
        data: { contactName: '<b>Jan</b> & "Syn"' },
      });
      await app
        .get(MailProcessor)
        .process({ type: 'appointment', template: 'RECEIVED', appointmentId: booking.id });
      const mail = transport.sent.at(-1)!;
      expect(mail.html).toContain('&lt;b&gt;Jan&lt;/b&gt; &amp; &quot;Syn&quot;');
      expect(mail.html).not.toContain('<b>Jan</b>');
    });
  });

  describe('hasło tymczasowe (mustChangePassword)', () => {
    it('do zmiany hasła dostępne tylko /auth/me i zmiana hasła', async () => {
      const user = await createUser(prisma, 'DISPATCHER');
      await prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: true } });
      const { agent, csrf } = await login(app, user.email);

      const me = await agent.get('/api/v1/auth/me').expect(200);
      expect(me.body.mustChangePassword).toBe(true);
      const blocked = await agent.get('/api/v1/appointments').expect(403);
      expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

      await agent
        .post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', csrf)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'Nowe-bezpieczne-haslo-42' })
        .expect(204);
      await agent.get('/api/v1/appointments').expect(200);
    });
  });
});
