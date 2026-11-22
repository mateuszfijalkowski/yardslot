import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Prisma } from '../src/generated/prisma/client.js';
import { addLocalDays, isoWeekday } from '../src/modules/availability/domain/local-time.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { StatsCache } from '../src/modules/stats/stats-cache.js';
import { loginAs } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';
import { testEnv } from './test-env.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Statystyki (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let yardId: string;
  let seq = 0;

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

  async function insert(
    data: Partial<Prisma.AppointmentUncheckedCreateInput> & {
      startAt: Date;
      endAt: Date;
      carrierCompanyId: string;
    },
  ) {
    seq++;
    return prisma.appointment.create({
      data: {
        referenceNumber: `YS-ST-${seq}`,
        yardId,
        type: 'DELIVERY',
        status: 'CONFIRMED',
        vehicleCount: 1,
        documentNumber: 'WZ/ST',
        truckPlate: 'PO12345',
        contactName: 'Anna Testowa',
        contactEmail: 'anna@example.com',
        checkInCode: `STA${String(seq).padStart(5, '0')}`,
        ...data,
      },
    });
  }

  it('agregaty: dziennie wg typu, obłożenie, punktualność, top firm, średnia aut, wyprzedzenie', async () => {
    const a = await createCarrierCompany(prisma, { name: 'Firma A' });
    const b = await createCarrierCompany(prisma, { name: 'Firma B' });
    const d1 = localDay(-3);
    const d2 = addLocalDays(d1, 1);
    const ago = (start: Date, ms: number) => new Date(start.getTime() - ms);

    const s1 = at(d1, '10:00');
    await insert({
      carrierCompanyId: a.id,
      vehicleCount: 2,
      startAt: s1,
      endAt: at(d1, '10:30'),
      status: 'COMPLETED',
      createdAt: ago(s1, 2 * HOUR),
    });
    const s2 = at(d1, '10:15');
    await insert({
      carrierCompanyId: a.id,
      type: 'PICKUP',
      vehicleCount: 3,
      vins: ['1M8GDM9AXKP042788', '1HGCM82633A004352', '5YJSA1E26HF000337'],
      startAt: s2,
      endAt: at(d1, '11:15'), // godziny 10 i 11
      status: 'CHECKED_IN',
      arrivedLate: true,
      createdAt: ago(s2, 2 * DAY),
    });
    const s3 = at(d2, '08:00');
    await insert({
      carrierCompanyId: b.id,
      startAt: s3,
      endAt: at(d2, '08:30'),
      status: 'NO_SHOW',
      createdAt: ago(s3, 10 * DAY),
    });
    // Nie liczą się do planowanych: anulowana i odrzucona; poza zakresem – wcale.
    await insert({
      carrierCompanyId: b.id,
      vehicleCount: 4,
      startAt: at(d2, '09:00'),
      endAt: at(d2, '10:00'),
      status: 'CANCELLED',
    });
    await insert({
      carrierCompanyId: b.id,
      startAt: at(d2, '12:00'),
      endAt: at(d2, '12:30'),
      status: 'REJECTED',
    });
    await insert({
      carrierCompanyId: a.id,
      startAt: at(addLocalDays(d1, -10), '10:00'),
      endAt: at(addLocalDays(d1, -10), '10:30'),
    });

    const { agent } = await loginAs(app, prisma, 'DISPATCHER');
    const res = await agent.get('/api/v1/stats/summary').query({ from: d1, to: d2 }).expect(200);

    expect(res.body).toMatchObject({
      from: d1,
      to: d2,
      timezone: 'Europe/Warsaw',
      totals: { appointments: 3, vehicles: 6, avgVehicles: 2, cancelled: 1, rejected: 1 },
      daily: [
        { date: d1, delivery: 1, pickup: 1 },
        { date: d2, delivery: 1, pickup: 0 },
      ],
      punctuality: { onTime: 1, late: 1, noShow: 1 },
      topCarriers: [
        { id: a.id, name: 'Firma A', appointments: 2, vehicles: 5 },
        { id: b.id, name: 'Firma B', appointments: 1, vehicles: 1 },
      ],
      leadTime: [
        { bucket: 'UNDER_1_DAY', count: 1 },
        { bucket: 'DAYS_1_3', count: 1 },
        { bucket: 'DAYS_3_7', count: 0 },
        { bucket: 'OVER_7_DAYS', count: 1 },
      ],
    });
    expect(res.body.occupancy).toEqual(
      [
        { weekday: isoWeekday(d1), hour: 10, count: 2 },
        { weekday: isoWeekday(d1), hour: 11, count: 1 },
        { weekday: isoWeekday(d2), hour: 8, count: 1 },
      ].sort((x, y) => x.weekday - y.weekday || x.hour - y.hour),
    );
    // Bez danych osobowych w odpowiedzi.
    expect(JSON.stringify(res.body)).not.toMatch(/anna@example\.com|Anna Testowa|PO12345/);
  });

  it('pusty zakres: zera i każdy dzień w serii', async () => {
    const admin = await loginAs(app, prisma, 'ADMIN');
    const res = await admin.agent
      .get('/api/v1/stats/summary')
      .query({ from: localDay(1), to: localDay(3) })
      .expect(200);
    expect(res.body.totals).toEqual({
      appointments: 0,
      vehicles: 0,
      avgVehicles: 0,
      cancelled: 0,
      rejected: 0,
    });
    expect(res.body.daily).toHaveLength(3);
    expect(res.body.occupancy).toEqual([]);
  });

  describe('cache w Redisie', () => {
    const config = (url: string) =>
      ({
        get: (key: string) => (key === 'REDIS_URL' ? url : 60),
      }) as unknown as ConstructorParameters<typeof StatsCache>[0];

    it('drugi odczyt z cache – bez ponownego liczenia', async () => {
      const cache = new StatsCache(config(testEnv['REDIS_URL']!));
      const key = `test-${crypto.randomUUID()}`;
      const compute = vi.fn(() => Promise.resolve({ value: 42 }));
      try {
        await expect.poll(() => cache.connected).toBe(true);
        expect(await cache.getOrCompute(key, compute)).toEqual({ value: 42 });
        expect(await cache.getOrCompute(key, compute)).toEqual({ value: 42 });
        expect(compute).toHaveBeenCalledTimes(1);
      } finally {
        await cache.onModuleDestroy();
      }
    });

    it('Redis niedostępny – liczy za każdym razem, bez błędu', async () => {
      const cache = new StatsCache(config('redis://127.0.0.1:1/0'));
      const compute = vi.fn(() => Promise.resolve(7));
      try {
        expect(await cache.getOrCompute('x', compute)).toBe(7);
        expect(await cache.getOrCompute('x', compute)).toBe(7);
        expect(compute).toHaveBeenCalledTimes(2);
      } finally {
        await cache.onModuleDestroy();
      }
    });
  });

  it('dostęp: dyspozytor i admin; ochrona i przewoźnik 403, bez logowania 401; walidacja zakresu', async () => {
    const query = { from: localDay(0), to: localDay(1) };
    await request(app.getHttpServer()).get('/api/v1/stats/summary').query(query).expect(401);
    for (const role of ['GATE', 'CARRIER'] as const) {
      const { agent } = await loginAs(app, prisma, role);
      await agent.get('/api/v1/stats/summary').query(query).expect(403);
    }
    const { agent } = await loginAs(app, prisma, 'DISPATCHER');
    const reversed = await agent
      .get('/api/v1/stats/summary')
      .query({ from: localDay(5), to: localDay(1) })
      .expect(422);
    expect(reversed.body.details[0].path).toBe('to');
    await agent
      .get('/api/v1/stats/summary')
      .query({ from: localDay(-400), to: localDay(0) })
      .expect(422);
  });
});
