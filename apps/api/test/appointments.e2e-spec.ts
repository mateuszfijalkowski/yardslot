import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { sha256 } from '../src/common/security/tokens.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs } from './auth-helpers.js';

type StaffSession = Awaited<ReturnType<typeof loginAs>>;
import { createTestApp, TestClock } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createYard, localDay } from './fixtures.js';

const VIN_A = '1M8GDM9AXKP042788';
const VIN_B = '1HGCM82633A004352';

function guestBody(startAt: Date, overrides: Record<string, unknown> = {}) {
  return {
    type: 'DELIVERY',
    startAt: startAt.toISOString(),
    vehicleCount: 1,
    documentNumber: 'WZ/2026/00001',
    truckPlate: 'WX 1234A',
    contactName: 'Jan Testowy',
    contactEmail: 'jan.testowy@example.com',
    companyName: 'Fikcyjny Transport',
    ...overrides,
  };
}

describe('Awizacje (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let yardId: string;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock });
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    clock.set(null);
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const book = (startAt: Date, overrides: Record<string, unknown> = {}) =>
    http().post('/api/v1/public/appointments').send(guestBody(startAt, overrides));

  /** Awizacja wstawiona bezpośrednio do bazy (scenariusze wjazdu, no-show itd.). */
  async function insertAppointment(
    data: Partial<Prisma.AppointmentUncheckedCreateInput> & { startAt: Date },
  ) {
    const n = await prisma.appointment.count();
    return prisma.appointment.create({
      data: {
        referenceNumber: `YS-TEST-${String(n).padStart(6, '0')}`,
        yardId,
        type: 'DELIVERY',
        status: 'CONFIRMED',
        endAt: new Date(data.startAt.getTime() + 30 * 60_000),
        vehicleCount: 1,
        documentNumber: 'WZ/TEST',
        truckPlate: 'PO55555',
        contactName: 'Anna Testowa',
        contactEmail: 'anna@example.com',
        checkInCode: `TST${String(n).padStart(5, '0')}`,
        ...data,
      },
    });
  }

  describe('POST /public/appointments – rezerwacja gościa', () => {
    it('tworzy zgłoszenie do weryfikacji; w bazie tylko hash tokenu linku', async () => {
      const start = at(localDay(2), '10:00');
      const res = await book(start, {
        type: 'PICKUP',
        vehicleCount: 2,
        vins: [VIN_A, VIN_B.toLowerCase()],
      }).expect(201);

      expect(res.body).toMatchObject({
        status: 'PENDING_VERIFICATION',
        type: 'PICKUP',
        startAt: start.toISOString(),
        endAt: at(localDay(2), '10:45').toISOString(), // 20 + 2×10 = 40 → 45 min
        vehicleCount: 2,
      });
      expect(res.body.referenceNumber).toMatch(/^YS-\d{4}-000001$/);
      expect(res.body.checkInCode).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
      expect(res.body.manageToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const saved = await prisma.appointment.findUniqueOrThrow({
        where: { id: res.body.id },
        include: { events: true, manageTokens: true },
      });
      expect(saved.manageTokens.map((t) => t.tokenHash)).toEqual([sha256(res.body.manageToken)]);
      expect(JSON.stringify(saved)).not.toContain(res.body.manageToken);
      expect(saved.vins).toEqual([VIN_A, VIN_B]);
      expect(saved.truckPlate).toBe('WX1234A');
      expect(saved.events).toMatchObject([
        { action: 'CREATED', actorType: 'GUEST', toStatus: 'PENDING_VERIFICATION' },
      ]);

      const second = await book(at(localDay(2), '12:00')).expect(201);
      expect(second.body.referenceNumber).toMatch(/-000002$/);
    });

    it('409 przy pełnym terminie – z propozycjami najbliższych wolnych godzin', async () => {
      const day = localDay(3);
      await book(at(day, '10:00')).expect(201);
      await book(at(day, '10:00')).expect(201);
      const res = await book(at(day, '10:00')).expect(409);

      expect(res.body.code).toBe('SLOT_UNAVAILABLE');
      expect(res.body.message).toBe(
        'Ten termin jest już zajęty – brak wolnego miejsca dla lawety.',
      );
      expect(res.body.details.reason).toBe('CAPACITY');
      expect(res.body.details.suggestions.map((s: { startAt: string }) => s.startAt)).toEqual([
        at(day, '09:30').toISOString(),
        at(day, '10:30').toISOString(),
        at(day, '09:15').toISOString(),
      ]);
    });

    it.each([
      ['poza siatką 15 min', () => at(localDay(2), '10:05'), 'OFF_GRID'],
      ['po zamknięciu', () => at(localDay(2), '21:45'), 'OUTSIDE_OPERATING_HOURS'],
      ['w przeszłości', () => at(localDay(-1), '10:00'), 'IN_PAST_OR_TOO_SOON'],
      ['poza horyzontem', () => at(localDay(30), '10:00'), 'BEYOND_HORIZON'],
    ])('409 %s', async (_label, start, reason) => {
      const res = await book(start()).expect(409);
      expect(res.body.details.reason).toBe(reason);
    });

    it('409 w czasie blokady placu', async () => {
      const day = localDay(4);
      await prisma.closure.create({
        data: { yardId, startsAt: at(day, '12:00'), endsAt: at(day, '14:00'), reason: 'Przegląd' },
      });
      const res = await book(at(day, '11:45')).expect(409);
      expect(res.body.details.reason).toBe('CLOSURE');
    });

    it('422: limit aut z konfiguracji placu, VIN-y przy odbiorze, błędny VIN', async () => {
      const start = at(localDay(2), '10:00');
      const tooMany = await book(start, { vehicleCount: 11 }).expect(422);
      expect(tooMany.body.details).toEqual([
        {
          path: 'vehicleCount',
          code: 'too_big',
          message: 'Jedna awizacja może obejmować najwyżej 10 aut.',
        },
      ]);
      const pickup = await book(start, { type: 'PICKUP', vehicleCount: 2, vins: [VIN_A] }).expect(
        422,
      );
      expect(pickup.body.details[0].path).toBe('vins');
      const badVin = await book(start, { vins: ['ABC'] }).expect(422);
      expect(badVin.body.details[0]).toMatchObject({
        path: 'vins.0',
        message: 'VIN musi mieć dokładnie 17 znaków.',
      });
      expect(await prisma.appointment.count()).toBe(0);
    });

    it('honeypot: wypełnione ukryte pole = odrzucenie bez zapisu', async () => {
      const res = await book(at(localDay(2), '10:00'), {
        website: 'http://spam.example.com',
      }).expect(422);
      expect(res.body.message).toBe('Nie udało się przyjąć zgłoszenia.');
      expect(await prisma.appointment.count()).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: 'public.honeypot_triggered' } })).toBe(
        1,
      );
    });
  });

  describe('Współbieżność – transakcja z blokadą doradczą', () => {
    it('20 równoległych rezerwacji tego samego terminu: przyjęte dokładnie tyle, ile wynosi limit (2)', async () => {
      const start = at(localDay(5), '10:00');
      const responses = await Promise.all(Array.from({ length: 20 }, () => book(start)));
      const statuses = responses.map((r) => r.status).sort();

      expect(statuses.filter((s) => s === 201)).toHaveLength(2);
      expect(statuses.filter((s) => s === 409)).toHaveLength(18);
      expect(await prisma.appointment.count({ where: { startAt: start } })).toBe(2);
      // Numery referencyjne bez dziur i duplikatów mimo równoległości.
      const refs = (await prisma.appointment.findMany({ select: { referenceNumber: true } })).map(
        (a) => a.referenceNumber,
      );
      expect(new Set(refs).size).toBe(2);
    });

    it('równoległe rezerwacje nachodzących przedziałów nie przekraczają limitu w żadnym momencie', async () => {
      const day = localDay(6);
      const starts = [
        '10:00',
        '10:15',
        '10:30',
        '10:00',
        '10:45',
        '10:15',
        '10:30',
        '11:00',
        '10:00',
        '10:45',
      ];
      const responses = await Promise.all(
        starts.flatMap((t) => [
          book(at(day, t), { vehicleCount: 2 }),
          book(at(day, t), { vehicleCount: 1 }),
        ]),
      );
      expect(responses.some((r) => r.status === 201)).toBe(true);
      expect(responses.every((r) => r.status === 201 || r.status === 409)).toBe(true);

      // Szczytowa liczba nachodzących na siebie awizacji (sweep po początkach przedziałów).
      const rows = await prisma.$queryRaw<{ peak: bigint }[]>`
        SELECT max(c) AS peak FROM (
          SELECT (SELECT count(*) FROM "Appointment" b WHERE b."startAt" <= a."startAt" AND b."endAt" > a."startAt") AS c
          FROM "Appointment" a
        ) x`;
      expect(Number(rows[0]!.peak)).toBeLessThanOrEqual(2);
    });
  });

  describe('Panel personelu', () => {
    let dispatcher: StaffSession;
    let gate: StaffSession;

    beforeEach(async () => {
      dispatcher = await loginAs(app, prisma, 'DISPATCHER');
      gate = await loginAs(app, prisma, 'GATE');
    });

    const createPending = async (
      day = localDay(2),
      time = '10:00',
      overrides: Record<string, unknown> = {},
    ) =>
      (await book(at(day, time), overrides).expect(201)).body as {
        id: string;
        referenceNumber: string;
        checkInCode: string;
      };

    it('RBAC: przewoźnik i anonim nie mają dostępu do panelu; brama nie zatwierdza', async () => {
      const { id } = await createPending();
      await http().get('/api/v1/appointments').expect(401);
      const carrier = await loginAs(app, prisma, 'CARRIER');
      await carrier.agent.get('/api/v1/appointments').expect(403);
      await carrier.agent.get(`/api/v1/appointments/${id}`).expect(403);
      await gate.agent.get(`/api/v1/appointments/${id}`).expect(200);
      await gate.agent
        .post(`/api/v1/appointments/${id}/approve`)
        .set('X-CSRF-Token', gate.csrf)
        .expect(403);
      await gate.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', gate.csrf)
        .send({ truckPlate: 'XX1' })
        .expect(403);
    });

    it('lista: filtry, wyszukiwarka (nr ref., rejestracja, VIN), sortowanie i paginacja', async () => {
      const a = await createPending(localDay(2), '08:00', { truckPlate: 'KR 777AB' });
      const b = await createPending(localDay(3), '09:00', {
        type: 'PICKUP',
        vehicleCount: 1,
        vins: [VIN_A],
      });
      const c = await createPending(localDay(4), '10:00');
      await dispatcher.agent
        .post(`/api/v1/appointments/${c.id}/approve`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .expect(200);

      const list = (query: Record<string, unknown>) =>
        dispatcher.agent.get('/api/v1/appointments').query(query).expect(200);

      const all = await list({ sort: 'startAt', order: 'desc', pageSize: 2 });
      expect(all.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([c.id, b.id]);
      expect((await list({ page: 2, pageSize: 2 })).body.items).toHaveLength(1);

      expect(
        (await list({ status: 'CONFIRMED' })).body.items.map((i: { id: string }) => i.id),
      ).toEqual([c.id]);
      expect((await list({ status: 'CONFIRMED,PENDING_VERIFICATION' })).body.total).toBe(3);
      expect((await list({ type: 'PICKUP' })).body.items[0].id).toBe(b.id);
      expect((await list({ q: 'kr777' })).body.items[0].id).toBe(a.id);
      expect((await list({ q: VIN_A.toLowerCase() })).body.items[0].id).toBe(b.id);
      expect((await list({ q: a.referenceNumber.slice(-6) })).body.items[0].id).toBe(a.id);
      expect(
        (await list({ from: localDay(3), to: localDay(3) })).body.items.map(
          (i: { id: string }) => i.id,
        ),
      ).toEqual([b.id]);

      await dispatcher.agent.get('/api/v1/appointments').query({ status: 'NIEZNANY' }).expect(422);
      await dispatcher.agent.get('/api/v1/appointments').query({ pageSize: 500 }).expect(422);
    });

    it('weryfikacja: zatwierdzenie, ponowna próba → 409, historia z autorem', async () => {
      const { id } = await createPending();
      const approved = await dispatcher.agent
        .post(`/api/v1/appointments/${id}/approve`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .expect(200);
      expect(approved.body.status).toBe('CONFIRMED');

      const again = await dispatcher.agent
        .post(`/api/v1/appointments/${id}/approve`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .expect(409);
      expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');

      const history = await gate.agent.get(`/api/v1/appointments/${id}/history`).expect(200);
      expect(history.body.map((e: { action: string }) => e.action)).toEqual([
        'CREATED',
        'APPROVED',
      ]);
      expect(history.body[1]).toMatchObject({
        actorType: 'USER',
        actor: { id: dispatcher.user.id, lastName: 'DISPATCHER' },
        fromStatus: 'PENDING_VERIFICATION',
        toStatus: 'CONFIRMED',
      });
      expect(
        await prisma.auditLog.count({ where: { action: 'appointment.approved', entityId: id } }),
      ).toBe(1);
    });

    it('odrzucenie i anulowanie przez personel wymagają powodu', async () => {
      const first = await createPending(localDay(2), '10:00');
      const second = await createPending(localDay(2), '12:00');
      const noReason = await dispatcher.agent
        .post(`/api/v1/appointments/${first.id}/reject`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({})
        .expect(422);
      expect(noReason.body.details[0].path).toBe('reason');

      const rejected = await dispatcher.agent
        .post(`/api/v1/appointments/${first.id}/reject`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ reason: 'Brak dokumentu wydania' })
        .expect(200);
      expect(rejected.body.status).toBe('REJECTED');

      await dispatcher.agent
        .post(`/api/v1/appointments/${second.id}/cancel`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ reason: '  ' })
        .expect(422);
      const cancelled = await dispatcher.agent
        .post(`/api/v1/appointments/${second.id}/cancel`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ reason: 'Zmiana planu wydań' })
        .expect(200);
      expect(cancelled.body).toMatchObject({
        status: 'CANCELLED',
        cancelledAt: expect.any(String),
      });

      const events = await prisma.appointmentEvent.findMany({
        where: { action: { in: ['REJECTED', 'CANCELLED'] } },
      });
      expect(events.map((e) => e.reason).sort()).toEqual([
        'Brak dokumentu wydania',
        'Zmiana planu wydań',
      ]);
      // Anulowana awizacja zwalnia pojemność.
      await book(at(localDay(2), '12:00')).expect(201);
      await book(at(localDay(2), '12:00')).expect(201);
    });

    it('przełożenie: kontrola dostępności, nowy czas obsługi, zdarzenie RESCHEDULED', async () => {
      const day = localDay(3);
      const { id } = await createPending(day, '08:00');
      await book(at(day, '14:00')).expect(201);
      await book(at(day, '14:00')).expect(201);

      const conflict = await dispatcher.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ startAt: at(day, '14:00').toISOString() })
        .expect(409);
      expect(conflict.body.details.reason).toBe('CAPACITY');
      expect(conflict.body.details.suggestions.length).toBeGreaterThan(0);

      const moved = await dispatcher.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ startAt: at(day, '15:00').toISOString(), vehicleCount: 3 })
        .expect(200);
      expect(moved.body).toMatchObject({
        startAt: at(day, '15:00').toISOString(),
        endAt: at(day, '16:00').toISOString(), // 20 + 3×10 = 50 → 60 min
        vehicleCount: 3,
        status: 'PENDING_VERIFICATION',
      });

      // Przełożenie „na siebie” (ten sam termin) nie koliduje z samym sobą.
      await dispatcher.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ startAt: at(day, '15:15').toISOString() })
        .expect(200);

      const events = await prisma.appointmentEvent.findMany({
        where: { appointmentId: id, action: 'RESCHEDULED' },
      });
      expect(events[0]?.metadata).toMatchObject({
        from: { startAt: at(day, '08:00').toISOString(), vehicleCount: 1 },
        to: { startAt: at(day, '15:00').toISOString(), vehicleCount: 3 },
      });
    });

    it('edycja: reguły VIN na stanie po zmianie; awizacji zakończonej nie da się edytować', async () => {
      const { id } = await createPending(localDay(2), '10:00', { vehicleCount: 1 });
      const tooManyVins = await dispatcher.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ vins: [VIN_A, VIN_B] })
        .expect(422);
      expect(tooManyVins.body.details[0].path).toBe('vins');

      const updated = await dispatcher.agent
        .patch(`/api/v1/appointments/${id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ vins: [VIN_A], driverName: 'Piotr Kierowca', trailerPlate: null })
        .expect(200);
      expect(updated.body).toMatchObject({
        vins: [VIN_A],
        driverName: 'Piotr Kierowca',
        trailerPlate: null,
      });
      expect(
        (
          await prisma.appointmentEvent.findFirstOrThrow({
            where: { appointmentId: id, action: 'UPDATED' },
          })
        ).metadata,
      ).toEqual({
        fields: ['vins', 'trailerPlate', 'driverName'],
      });

      const done = await insertAppointment({
        startAt: at(localDay(-1), '10:00'),
        status: 'COMPLETED',
      });
      const res = await dispatcher.agent
        .patch(`/api/v1/appointments/${done.id}`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ driverName: 'X Y' })
        .expect(409);
      expect(res.body.code).toBe('INVALID_STATUS_TRANSITION');
    });

    it('brama: wjazd po kodzie (spóźnienie po tolerancji), wyjazd, no-show', async () => {
      const day = localDay(1);
      const onTime = await insertAppointment({ startAt: at(day, '11:00') });
      const late = await insertAppointment({ startAt: at(day, '10:00') });
      const absent = await insertAppointment({ startAt: at(day, '11:30') });
      const tomorrow = await insertAppointment({ startAt: at(localDay(2), '10:00') });
      clock.set(at(day, '11:10'));

      const checkIn = (code: string) =>
        gate.agent.post('/api/v1/gate/check-in').set('X-CSRF-Token', gate.csrf).send({ code });

      const first = await checkIn(onTime.checkInCode.toLowerCase()).expect(200);
      expect(first.body).toMatchObject({
        status: 'CHECKED_IN',
        arrivedLate: false,
        checkedInAt: at(day, '11:10').toISOString(),
      });
      expect((await checkIn(late.checkInCode).expect(200)).body.arrivedLate).toBe(true); // 70 min po starcie
      expect((await checkIn(onTime.checkInCode).expect(409)).body.code).toBe(
        'INVALID_STATUS_TRANSITION',
      );
      expect((await checkIn(tomorrow.checkInCode).expect(409)).body.details.error).toBe(
        'CHECK_IN_WRONG_DAY',
      );
      await checkIn('ZZZZZZZZ').expect(404);

      const out = await gate.agent
        .post(`/api/v1/appointments/${onTime.id}/check-out`)
        .set('X-CSRF-Token', gate.csrf)
        .expect(200);
      expect(out.body).toMatchObject({
        status: 'COMPLETED',
        completedAt: at(day, '11:10').toISOString(),
      });

      const noShow = () =>
        gate.agent
          .post(`/api/v1/appointments/${absent.id}/no-show`)
          .set('X-CSRF-Token', gate.csrf)
          .send({});
      expect((await noShow().expect(409)).body.details.error).toBe('NO_SHOW_TOO_EARLY');
      clock.set(at(day, '12:00'));
      expect((await noShow().expect(200)).body.status).toBe('NO_SHOW');
    });

    it('notatki wewnętrzne: dodaje dyspozytor i brama, lista z autorem', async () => {
      const { id } = await createPending();
      await dispatcher.agent
        .post(`/api/v1/appointments/${id}/notes`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send({ body: 'Auta w sektorze B.' })
        .expect(201);
      await gate.agent
        .post(`/api/v1/appointments/${id}/notes`)
        .set('X-CSRF-Token', gate.csrf)
        .send({ body: '' })
        .expect(422);
      await gate.agent
        .post(`/api/v1/appointments/${id}/notes`)
        .set('X-CSRF-Token', gate.csrf)
        .send({ body: 'Kierowca bez kamizelki.' })
        .expect(201);
      const notes = await dispatcher.agent.get(`/api/v1/appointments/${id}/notes`).expect(200);
      expect(
        notes.body.map((n: { body: string; author: { lastName: string } }) => [
          n.body,
          n.author.lastName,
        ]),
      ).toEqual([
        ['Auta w sektorze B.', 'DISPATCHER'],
        ['Kierowca bez kamizelki.', 'GATE'],
      ]);
      await dispatcher.agent.get(`/api/v1/appointments/${crypto.randomUUID()}/notes`).expect(404);
      await dispatcher.agent.get('/api/v1/appointments/nie-uuid').expect(422);
    });
  });
});
