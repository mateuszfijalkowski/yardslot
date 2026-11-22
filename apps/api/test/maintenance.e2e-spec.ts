import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Prisma } from '../src/generated/prisma/client.js';
import {
  ANONYMIZED_EMAIL,
  MaintenanceService,
} from '../src/modules/maintenance/maintenance.service.js';
import { MailProcessor } from '../src/modules/notifications/mail/mail.processor.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs } from './auth-helpers.js';
import { createTestApp, TestClock } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { flushAsync, InMemoryMailQueue, RecordingMailTransport } from './fakes.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Zadania cykliczne i przypomnienia (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let maintenance: MaintenanceService;
  let yardId: string;
  let companyId: string;
  const clock = new TestClock();
  const queue = new InMemoryMailQueue();
  const transport = new RecordingMailTransport();

  beforeAll(async () => {
    app = await createTestApp({ clock, mailQueue: queue, mailTransport: transport });
    prisma = app.get(PrismaService);
    maintenance = app.get(MaintenanceService);
  });

  beforeEach(async () => {
    clock.set(null);
    queue.clear();
    transport.clear();
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id;
    companyId = (await createCarrierCompany(prisma)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  let seq = 0;
  async function insert(data: Partial<Prisma.AppointmentUncheckedCreateInput> & { startAt: Date }) {
    seq++;
    return prisma.appointment.create({
      data: {
        referenceNumber: `YS-M-${String(seq).padStart(6, '0')}`,
        yardId,
        type: 'DELIVERY',
        status: 'CONFIRMED',
        endAt: new Date(data.startAt.getTime() + 30 * 60_000),
        vehicleCount: 1,
        documentNumber: 'WZ/M',
        truckPlate: 'PO11111',
        contactName: 'Anna Testowa',
        contactEmail: 'anna@example.com',
        carrierCompanyId: companyId,
        checkInCode: `MNT${String(seq).padStart(5, '0')}`,
        ...data,
      },
    });
  }

  describe('przypomnienie 24 h przed', () => {
    it('zatwierdzenie planuje przypomnienie, anulowanie je usuwa', async () => {
      const appt = await insert({
        status: 'PENDING_VERIFICATION',
        startAt: at(localDay(3), '10:00'),
      });
      const { agent, csrf } = await loginAs(app, prisma, 'DISPATCHER');
      await agent
        .post(`/api/v1/appointments/${appt.id}/approve`)
        .set('X-CSRF-Token', csrf)
        .expect(200);
      await flushAsync();

      const reminder = queue.jobs.find((j) => j.options.jobId === `reminder-${appt.id}`);
      expect(reminder?.job).toMatchObject({ template: 'REMINDER' });
      const expectedDelay = appt.startAt.getTime() - DAY - Date.now();
      expect(Math.abs(reminder!.options.delayMs! - expectedDelay)).toBeLessThan(10_000);

      await agent
        .post(`/api/v1/appointments/${appt.id}/cancel`)
        .set('X-CSRF-Token', csrf)
        .send({ reason: 'Zmiana planów' })
        .expect(200);
      await flushAsync();
      expect(queue.jobs.some((j) => j.options.jobId === `reminder-${appt.id}`)).toBe(false);
      expect(queue.removed).toContain(`reminder-${appt.id}`);
    });

    it('potwierdzenie na mniej niż dobę przed przyjazdem – bez przypomnienia', async () => {
      const appt = await insert({
        status: 'PENDING_VERIFICATION',
        startAt: new Date(Date.now() + 10 * HOUR),
      });
      const { agent, csrf } = await loginAs(app, prisma, 'DISPATCHER');
      await agent
        .post(`/api/v1/appointments/${appt.id}/approve`)
        .set('X-CSRF-Token', csrf)
        .expect(200);
      await flushAsync();
      expect(queue.jobs.some((j) => j.options.jobId === `reminder-${appt.id}`)).toBe(false);
    });

    it('wysłanie ustawia reminderSentAt – drugie zadanie jest pomijane (idempotencja)', async () => {
      const appt = await insert({ startAt: new Date(Date.now() + 20 * HOUR) });
      const processor = app.get(MailProcessor);
      const job = { type: 'appointment', template: 'REMINDER', appointmentId: appt.id } as const;
      expect(await processor.process(job)).toBe('sent');
      expect(await processor.process(job)).toBe('skipped');
      expect(transport.sent).toHaveLength(1);
      expect(transport.sent[0]!.subject).toContain('Przypomnienie');
      expect(transport.sent[0]!.attachments!.some((a) => a.filename.endsWith('.ics'))).toBe(true);
    });

    it('sweeper: należne, niewysłane przypomnienia trafiają do kolejki', async () => {
      const due = await insert({ startAt: new Date(Date.now() + 12 * HOUR) });
      await prisma.appointmentEvent.create({
        data: {
          appointmentId: due.id,
          actorType: 'USER',
          action: 'APPROVED',
          toStatus: 'CONFIRMED',
          createdAt: new Date(Date.now() - 3 * DAY),
        },
      });
      // Potwierdzona 2 h temu (mniej niż dobę przed startem) – przypomnienie nie było należne.
      const late = await insert({ startAt: new Date(Date.now() + 12 * HOUR) });
      await prisma.appointmentEvent.create({
        data: {
          appointmentId: late.id,
          actorType: 'USER',
          action: 'APPROVED',
          toStatus: 'CONFIRMED',
          createdAt: new Date(Date.now() - 2 * HOUR),
        },
      });
      expect(await maintenance.runReminderSweep()).toBe(1);
      expect(queue.templatesFor(due.id)).toEqual(['REMINDER']);
      expect(await maintenance.runReminderSweep()).toBe(1);
      expect(queue.templatesFor(due.id)).toEqual(['REMINDER']); // bez duplikatu
    });
  });

  it('no-show: potwierdzone bez wjazdu po noShowAfterMinutes → NO_SHOW (system)', async () => {
    const overdue = await insert({ startAt: new Date(Date.now() - 2 * HOUR) });
    const recent = await insert({ startAt: new Date(Date.now() - 30 * 60_000) });
    expect(await maintenance.runNoShowSweep()).toBe(1);

    const saved = await prisma.appointment.findUniqueOrThrow({
      where: { id: overdue.id },
      include: { events: true },
    });
    expect(saved.status).toBe('NO_SHOW');
    expect(saved.events.at(-1)).toMatchObject({ action: 'MARKED_NO_SHOW', actorType: 'SYSTEM' });
    expect((await prisma.appointment.findUniqueOrThrow({ where: { id: recent.id } })).status).toBe(
      'CONFIRMED',
    );
    expect(await maintenance.runNoShowSweep()).toBe(0);
  });

  it('anonimizacja: dane osobowe po okresie retencji, świeże awizacje bez zmian', async () => {
    const old = await insert({
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 100 * DAY),
      driverName: 'Jan Kierowca',
      driverPhone: '+48 600 000 000',
      carrierNote: 'Kontakt do kierowcy: Jan, tel. jak wyżej',
    });
    const fresh = await insert({
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 10 * DAY),
      driverName: 'Piotr Kierowca',
    });

    expect(await maintenance.runAnonymization()).toBe(1);
    const anonymized = await prisma.appointment.findUniqueOrThrow({ where: { id: old.id } });
    expect(anonymized).toMatchObject({
      contactEmail: ANONYMIZED_EMAIL,
      driverName: null,
      driverPhone: null,
      carrierNote: null,
      // Dane do statystyk zostają (firma, liczba aut, status).
      carrierCompanyId: companyId,
      vehicleCount: 1,
      status: 'COMPLETED',
    });
    expect(anonymized.anonymizedAt).not.toBeNull();
    expect(await prisma.appointment.findUniqueOrThrow({ where: { id: fresh.id } })).toMatchObject({
      contactEmail: 'anna@example.com',
      driverName: 'Piotr Kierowca',
    });
    expect(await maintenance.runAnonymization()).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: 'gdpr.personal_data_anonymized' } }),
    ).toBe(1);
  });

  it('OCP: ostrzeżenie raz na polisę, tylko dla aktywnych firm w oknie 14 dni', async () => {
    const soon = await createCarrierCompany(prisma, {
      name: 'OCP wkrótce',
      ocpValidUntil: new Date(Date.now() + 10 * DAY),
    });
    await createCarrierCompany(prisma, {
      name: 'OCP wygasło',
      ocpValidUntil: new Date(Date.now() - DAY),
    });
    await createCarrierCompany(prisma, {
      name: 'Zawieszona',
      status: 'SUSPENDED',
      ocpValidUntil: new Date(Date.now() + 5 * DAY),
    });
    expect(await maintenance.runOcpWarnings()).toBe(1);
    expect(queue.jobs.at(-1)!.job).toEqual({ type: 'ocp-expiring', companyIds: [soon.id] });
    expect(await maintenance.runOcpWarnings()).toBe(0);

    // Mail do adminów z listą firm.
    await loginAs(app, prisma, 'ADMIN');
    await app.get(MailProcessor).process({ type: 'ocp-expiring', companyIds: [soon.id] });
    expect(transport.sent.at(-1)!.text).toContain('OCP wkrótce');
  });
});
