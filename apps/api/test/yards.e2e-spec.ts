import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

describe('Konfiguracja placu i dostępność (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let yardId: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('RBAC', () => {
    it('odczyt konfiguracji: personel tak, przewoźnik i anonim nie', async () => {
      await http().get('/api/v1/yards').expect(401);
      for (const role of ['GATE', 'DISPATCHER', 'ADMIN'] as const) {
        const { agent } = await loginAs(app, prisma, role);
        const res = await agent.get(`/api/v1/yards/${yardId}`).expect(200);
        expect(res.body.rules.maxConcurrentTrucks).toBe(2);
        expect(res.body.operatingHours).toHaveLength(7);
      }
      const carrier = await loginAs(app, prisma, 'CARRIER');
      expect((await carrier.agent.get('/api/v1/yards').expect(403)).body.code).toBe('FORBIDDEN');
    });

    it('zmiany konfiguracji: tylko admin i tylko z tokenem CSRF', async () => {
      const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
      await dispatcher.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ rules: { maxConcurrentTrucks: 5 } })
        .expect(403);

      const admin = await loginAs(app, prisma, 'ADMIN');
      const noCsrf = await admin.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .send({ rules: { maxConcurrentTrucks: 5 } })
        .expect(403);
      expect(noCsrf.body.code).toBe('CSRF_TOKEN_INVALID');
    });
  });

  describe('PATCH /admin/yards/:id', () => {
    it('zmienia część reguł i zapisuje różnice w logu audytu', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const res = await admin.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ name: 'Plac Północ', rules: { maxConcurrentTrucks: null, minutesPerVehicle: 5 } })
        .expect(200);
      expect(res.body.name).toBe('Plac Północ');
      expect(res.body.rules).toMatchObject({
        maxConcurrentTrucks: null,
        minutesPerVehicle: 5,
        baseHandlingMinutes: 20,
      });

      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'yard.updated' } });
      expect(audit.actorUserId).toBe(admin.user.id);
      expect(audit.metadata).toEqual({
        changes: {
          name: ['Plac testowy', 'Plac Północ'],
          maxConcurrentTrucks: [2, null],
          minutesPerVehicle: [10, 5],
        },
      });
    });

    it('sprawdza spójność reguł po scaleniu z obecnymi wartościami (422)', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const res = await admin.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ rules: { noShowAfterMinutes: 10 } }) // tolerancja spóźnienia = 30
        .expect(422);
      expect(res.body.details[0].path).toBe('rules.noShowAfterMinutes');

      await admin.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ rules: { slotGranularityMinutes: 7 } })
        .expect(422);
      await admin.agent
        .patch(`/api/v1/admin/yards/${yardId}`)
        .set('X-CSRF-Token', admin.csrf)
        .send({})
        .expect(422);
    });
  });

  describe('Godziny pracy i blokady', () => {
    it('PUT godzin pracy wymaga pełnego tygodnia i zmienia dostępność', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        isClosed: weekday >= 6,
        opensAt: weekday >= 6 ? null : '07:00',
        closesAt: weekday >= 6 ? null : '15:30',
      }));
      await admin.agent
        .put(`/api/v1/admin/yards/${yardId}/operating-hours`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ days: week.slice(0, 6) })
        .expect(422);
      const res = await admin.agent
        .put(`/api/v1/admin/yards/${yardId}/operating-hours`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ days: week })
        .expect(200);
      expect(res.body.operatingHours[0]).toEqual({
        weekday: 1,
        isClosed: false,
        opensAt: '07:00',
        closesAt: '15:30',
      });
      expect(res.body.operatingHours[6]).toEqual({
        weekday: 7,
        isClosed: true,
        opensAt: null,
        closesAt: null,
      });
    });

    it('tworzy, listuje i usuwa blokadę; blokada zamyka termin w kalendarzu publicznym', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const day = localDay(3);
      const created = await admin.agent
        .post(`/api/v1/admin/yards/${yardId}/closures`)
        .set('X-CSRF-Token', admin.csrf)
        .send({
          startsAt: at(day, '00:00').toISOString(),
          endsAt: at(day, '23:59').toISOString(),
          reason: 'Inwentaryzacja',
        })
        .expect(201);

      const list = await admin.agent
        .get(`/api/v1/yards/${yardId}/closures`)
        .query({ from: at(day, '12:00').toISOString(), to: at(day, '13:00').toISOString() })
        .expect(200);
      expect(list.body.map((c: { id: string }) => c.id)).toEqual([created.body.id]);

      const availability = await admin.agent
        .get('/api/v1/availability')
        .query({ from: day, to: day })
        .expect(200);
      expect(availability.body.days[0]).toEqual({ date: day, level: 'closed', freeSlotCount: 0 });

      await admin.agent
        .delete(`/api/v1/admin/yards/${yardId}/closures/${created.body.id}`)
        .set('X-CSRF-Token', admin.csrf)
        .expect(204);
      await admin.agent
        .delete(`/api/v1/admin/yards/${yardId}/closures/${created.body.id}`)
        .set('X-CSRF-Token', admin.csrf)
        .expect(404);
      expect(await prisma.auditLog.count({ where: { entityType: 'Closure' } })).toBe(2);
    });

    it('odrzuca blokadę z końcem przed początkiem', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const res = await admin.agent
        .post(`/api/v1/admin/yards/${yardId}/closures`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ startsAt: '2026-12-10T12:00:00Z', endsAt: '2026-12-10T10:00:00Z', reason: 'X' })
        .expect(422);
      expect(res.body.details[0].path).toBe('endsAt');
    });
  });

  describe('Kalendarz dostępności (tylko po zalogowaniu)', () => {
    let carrier: Awaited<ReturnType<typeof loginAs>>;
    beforeEach(async () => {
      carrier = await loginAs(app, prisma, 'CARRIER');
    });

    it('bez logowania 401 (obłożenie placu nie jest publiczne)', async () => {
      for (const url of [
        '/api/v1/availability/yard',
        '/api/v1/availability',
        '/api/v1/availability/slots',
      ]) {
        await http().get(url).expect(401);
      }
    });

    it('GET /availability/yard nie ujawnia limitów wewnętrznych', async () => {
      const res = await carrier.agent.get('/api/v1/availability/yard').expect(200);
      expect(res.body).toMatchObject({
        id: yardId,
        name: 'Plac testowy',
        timezone: 'Europe/Warsaw',
        requireDispatcherApproval: false,
      });
      expect(res.body).not.toHaveProperty('maxConcurrentTrucks');
      expect(res.body).not.toHaveProperty('rules');
    });

    it('GET /availability zwraca poziom każdego dnia i limituje zakres', async () => {
      const from = localDay(1);
      const to = localDay(7);
      const res = await carrier.agent
        .get('/api/v1/availability')
        .query({ from, to, vehicleCount: 2 })
        .expect(200);
      expect(res.body).toMatchObject({ yardId, vehicleCount: 2, durationMinutes: 45 });
      expect(res.body.days).toHaveLength(7);
      expect(res.body.days.every((d: { level: string }) => d.level === 'free')).toBe(true);

      const tooWide = await carrier.agent
        .get('/api/v1/availability')
        .query({ from, to: localDay(80) })
        .expect(422);
      expect(tooWide.body.details[0].path).toBe('to');
      expect(
        (
          await carrier.agent
            .get('/api/v1/availability')
            .query({ from: localDay(-40), to: localDay(-30) })
            .expect(200)
        ).body.days.every((d: { level: string }) => d.level === 'closed'),
      ).toBe(true);
    });

    it('GET /availability/slots: siatka startów, zajętość, brak danych osobowych', async () => {
      const day = localDay(2);
      const company = await createCarrierCompany(prisma, { name: 'Firma Obca' });
      // Dwie aktywne awizacje 10:00–11:00 wypełniają limit (2) w tym przedziale.
      for (let i = 0; i < 2; i++) {
        await prisma.appointment.create({
          data: {
            referenceNumber: `YS-TEST-${i}`,
            yardId,
            type: 'DELIVERY',
            status: 'CONFIRMED',
            startAt: at(day, '10:00'),
            endAt: at(day, '11:00'),
            vehicleCount: 4,
            documentNumber: 'WZ/1',
            truckPlate: 'WX12345',
            contactName: 'Osoba Prywatna',
            contactEmail: 'prywatny@example.com',
            carrierCompanyId: company.id,
            checkInCode: `CODE000${i}`,
          },
        });
      }
      const res = await carrier.agent
        .get('/api/v1/availability/slots')
        .query({ date: day, vehicleCount: 1 })
        .expect(200);
      const starts = res.body.slots.map((s: { startAt: string }) => s.startAt);
      expect(res.body.durationMinutes).toBe(30);
      expect(starts).toContain(at(day, '09:30').toISOString());
      expect(starts).not.toContain(at(day, '09:45').toISOString());
      expect(starts).not.toContain(at(day, '10:30').toISOString());
      expect(starts).toContain(at(day, '11:00').toISOString());
      expect(JSON.stringify(res.body)).not.toMatch(/prywatny|Osoba|WX12345|YS-TEST|Firma Obca/);
    });
  });
});
