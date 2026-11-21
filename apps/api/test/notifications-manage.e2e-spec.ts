import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { MailProcessor } from '../src/modules/notifications/mail/mail.processor.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, loginAs, TEST_PASSWORD } from './auth-helpers.js';
import { createTestApp, TestClock } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { flushAsync, InMemoryMailQueue, RecordingMailTransport } from './fakes.js';
import { at, createYard, localDay } from './fixtures.js';

const VIN_A = '1M8GDM9AXKP042788';
const VIN_B = '1HGCM82633A004352';

function guestBody(startAt: Date, overrides: Record<string, unknown> = {}) {
  return {
    type: 'DELIVERY',
    startAt: startAt.toISOString(),
    vehicleCount: 2,
    documentNumber: 'WZ/2026/00042',
    truckPlate: 'WX 1234A',
    contactName: 'Jan Testowy',
    contactEmail: 'jan.testowy@example.com',
    companyName: 'Fikcyjny Transport',
    ...overrides,
  };
}

describe('Powiadomienia i link zarządzania (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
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
    await createYard(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function book(startAt = at(localDay(3), '10:00'), overrides: Record<string, unknown> = {}) {
    const res = await http()
      .post('/api/v1/public/appointments')
      .send(guestBody(startAt, overrides))
      .expect(201);
    await flushAsync();
    return res.body as { id: string; manageToken: string; referenceNumber: string };
  }

  describe('zdarzenia → kolejka maili', () => {
    it('rezerwacja gościa → „przyjęte”; zadanie bez danych osobowych i bez tokenu', async () => {
      const booking = await book();
      expect(queue.templatesFor(booking.id)).toEqual(['RECEIVED']);
      const serialized = JSON.stringify(queue.jobs);
      expect(serialized).not.toContain('jan.testowy');
      expect(serialized).not.toContain(booking.manageToken);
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
    it('potwierdzenie: QR osadzony, .ics w załączniku, działający link zarządzania', async () => {
      const booking = await book();
      await prisma.appointment.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });

      const result = await app
        .get(MailProcessor)
        .process({ type: 'appointment', template: 'CONFIRMED', appointmentId: booking.id });
      expect(result).toBe('sent');

      const mail = transport.sent.at(-1)!;
      expect(mail.to).toBe('jan.testowy@example.com');
      expect(mail.subject).toBe(`Awizacja ${booking.referenceNumber} potwierdzona`);
      expect(mail.html).toContain('src="cid:qr-check-in"');
      expect(mail.text).toContain('Kod wjazdu');
      const qr = mail.attachments!.find((a) => a.cid === 'qr-check-in')!;
      expect(qr.contentType).toBe('image/png');
      expect((qr.content as Buffer).subarray(1, 4).toString()).toBe('PNG');
      const ics = mail.attachments!.find((a) => a.filename.endsWith('.ics'))!;
      expect(String(ics.content)).toContain(`UID:${booking.id}@yardslot`);
      // Link w .ics byłby wyciekiem (kalendarze bywają współdzielone) – tylko w treści maila.
      expect(String(ics.content)).not.toContain('/zarzadzaj/');

      const token = /\/zarzadzaj\/([A-Za-z0-9_-]{43})/.exec(mail.text)![1]!;
      expect(token).not.toBe(booking.manageToken); // każdy mail – własny token
      await http().get(`/api/v1/public/appointments/manage/${token}`).expect(200);
      await http().get(`/api/v1/public/appointments/manage/${booking.manageToken}`).expect(200);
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
      const booking = await book(undefined, { contactName: '<b>Jan</b> & "Syn"' });
      await app
        .get(MailProcessor)
        .process({ type: 'appointment', template: 'RECEIVED', appointmentId: booking.id });
      const mail = transport.sent.at(-1)!;
      expect(mail.html).toContain('&lt;b&gt;Jan&lt;/b&gt; &amp; &quot;Syn&quot;');
      expect(mail.html).not.toContain('<b>Jan</b>');
    });
  });

  describe('link zarządzania (gość)', () => {
    const manage = (token: string) => `/api/v1/public/appointments/manage/${token}`;

    it('podgląd: dane awizacji i uprawnienia, bez e-maila kontaktowego i kodu przed potwierdzeniem', async () => {
      const booking = await book();
      const res = await http().get(manage(booking.manageToken)).expect(200);
      expect(res.body).toMatchObject({
        referenceNumber: booking.referenceNumber,
        status: 'PENDING_VERIFICATION',
        checkInCode: null,
        permissions: { canEditDetails: true, canReschedule: true, canCancel: true },
      });
      expect(JSON.stringify(res.body)).not.toContain('jan.testowy@example.com');
    });

    it('uzupełnienie VIN-ów i kierowcy (dostawa) – bez zmiany statusu', async () => {
      const booking = await book();
      const res = await http()
        .patch(manage(booking.manageToken))
        .send({
          vins: [VIN_A, VIN_B],
          driverName: 'Piotr Kierowca',
          driverPhone: '+48 600 100 200',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        vins: [VIN_A, VIN_B],
        driverName: 'Piotr Kierowca',
        status: 'PENDING_VERIFICATION',
      });
      const history = await prisma.appointmentEvent.findMany({
        where: { appointmentId: booking.id },
      });
      expect(history.at(-1)).toMatchObject({ action: 'UPDATED', actorType: 'GUEST' });
    });

    it('więcej VIN-ów niż aut → 422', async () => {
      const booking = await book(undefined, { vehicleCount: 1 });
      await http()
        .patch(manage(booking.manageToken))
        .send({ vins: [VIN_A, VIN_B] })
        .expect(422);
    });

    it('przełożenie potwierdzonej awizacji wraca do weryfikacji i wysyła mail o zmianie', async () => {
      const booking = await book();
      await prisma.appointment.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });
      queue.clear();
      const res = await http()
        .patch(manage(booking.manageToken))
        .send({ startAt: at(localDay(5), '08:00').toISOString() })
        .expect(200);
      expect(res.body.status).toBe('PENDING_VERIFICATION');
      await flushAsync();
      expect(queue.templatesFor(booking.id)).toEqual(['RESCHEDULED']);
    });

    it('po terminie zmian (cutoff) przełożenie i anulowanie → 409, uzupełnianie VIN dalej działa', async () => {
      const start = at(localDay(3), '10:00');
      const booking = await book(start);
      clock.set(new Date(start.getTime() - 60 * 60_000)); // godzina przed, cutoff = 2 h
      const view = await http().get(manage(booking.manageToken)).expect(200);
      expect(view.body.permissions).toEqual({
        canEditDetails: true,
        canReschedule: false,
        canCancel: false,
      });
      await http()
        .patch(manage(booking.manageToken))
        .send({ startAt: at(localDay(5), '08:00').toISOString() })
        .expect(409);
      await http().delete(manage(booking.manageToken)).expect(409);
      await http()
        .patch(manage(booking.manageToken))
        .send({ vins: [VIN_A] })
        .expect(200);
    });

    it('anulowanie przez gościa → CANCELLED, mail, dalsza edycja zablokowana', async () => {
      const booking = await book();
      const res = await http().delete(manage(booking.manageToken)).expect(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(res.body.permissions.canEditDetails).toBe(false);
      await flushAsync();
      expect(queue.templatesFor(booking.id)).toEqual(['RECEIVED', 'CANCELLED']);
      await http()
        .patch(manage(booking.manageToken))
        .send({ vins: [VIN_A] })
        .expect(409);
    });

    it('plik .ics: text/calendar, załącznik z numerem awizacji', async () => {
      const booking = await book();
      const res = await http()
        .get(`${manage(booking.manageToken)}/ics`)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/calendar');
      expect(res.headers['content-disposition']).toContain(`${booking.referenceNumber}.ics`);
      expect(res.text).toContain('BEGIN:VEVENT');
    });

    it('nieznany token → 404, wygasły → 410', async () => {
      await http()
        .get(manage('x'.repeat(43)))
        .expect(404);
      await http().get(manage('za-krotki')).expect(404);
      const booking = await book();
      await prisma.manageToken.updateMany({
        where: { appointmentId: booking.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const res = await http().get(manage(booking.manageToken)).expect(410);
      expect(res.body.code).toBe('LINK_EXPIRED');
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
