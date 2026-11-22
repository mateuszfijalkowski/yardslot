import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

const VIN_A = '1M8GDM9AXKP042788';
const VIN_B = '1HGCM82633A004352';
const VIN_C = '5YJSA1E26HF000337';

/** Backlog B1: laweta nie zabrała jednego auta – usunięcie z awizacji (ochrona, dyspozytor). */
describe('Usunięcie auta z awizacji (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let yardId: string;
  let companyId: string;
  let seq = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id; // 20 min + 10 min/auto, siatka 15
    companyId = (await createCarrierCompany(prisma)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  async function insert(data: Partial<Prisma.AppointmentUncheckedCreateInput>) {
    seq++;
    const startAt = at(localDay(2), '10:00');
    return prisma.appointment.create({
      data: {
        referenceNumber: `YS-RV-${seq}`,
        yardId,
        type: 'PICKUP',
        status: 'CHECKED_IN',
        startAt,
        endAt: new Date(startAt.getTime() + 60 * 60_000),
        vehicleCount: 3,
        vins: [VIN_A, VIN_B, VIN_C],
        documentNumber: 'WZ/RV',
        truckPlate: 'PO12345',
        contactName: 'Anna Testowa',
        contactEmail: 'anna@example.com',
        carrierCompanyId: companyId,
        checkInCode: `RMV${String(seq).padStart(5, '0')}`,
        ...data,
      },
    });
  }

  it('ochrona usuwa auto po VIN-ie: mniej aut, krótsza obsługa, zdarzenie z powodem', async () => {
    const appt = await insert({});
    const gate = await loginAs(app, prisma, 'GATE');
    const res = await gate.agent
      .post(`/api/v1/appointments/${appt.id}/remove-vehicle`)
      .set('X-CSRF-Token', gate.csrf)
      .send({ vin: VIN_B.toLowerCase(), reason: 'Auto uszkodzone – zostaje na placu' })
      .expect(200);
    expect(res.body).toMatchObject({ vehicleCount: 2, vins: [VIN_A, VIN_C], status: 'CHECKED_IN' });
    // 20 + 2×10 = 40 → 45 min (siatka 15)
    expect(Date.parse(res.body.endAt) - Date.parse(res.body.startAt)).toBe(45 * 60_000);

    const history = await gate.agent.get(`/api/v1/appointments/${appt.id}/history`).expect(200);
    expect(history.body.at(-1)).toMatchObject({
      action: 'VEHICLE_REMOVED',
      reason: 'Auto uszkodzone – zostaje na placu',
      metadata: { vin: VIN_B, from: 3, to: 2 },
    });
  });

  it('wszystkie auta mają VIN – bez wskazania VIN-u 422; obcy VIN 422', async () => {
    const appt = await insert({});
    const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
    const post = (body: object) =>
      dispatcher.agent
        .post(`/api/v1/appointments/${appt.id}/remove-vehicle`)
        .set('X-CSRF-Token', dispatcher.csrf)
        .send(body);
    const missing = await post({ reason: 'Nie zabrano' }).expect(422);
    expect(missing.body.details[0].path).toBe('vin');
    await post({ vin: '2T1BURHE0JC034461', reason: 'Nie zabrano' }).expect(422);
  });

  it('dostawa bez VIN-ów: usunięcie auta bez numeru', async () => {
    const appt = await insert({ type: 'DELIVERY', vins: [], vehicleCount: 2 });
    const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
    const res = await dispatcher.agent
      .post(`/api/v1/appointments/${appt.id}/remove-vehicle`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ reason: 'Przyjechało mniej aut' })
      .expect(200);
    expect(res.body.vehicleCount).toBe(1);
  });

  it('ostatnie auto albo zły status → 409', async () => {
    const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
    const single = await insert({ vehicleCount: 1, vins: [VIN_A] });
    await dispatcher.agent
      .post(`/api/v1/appointments/${single.id}/remove-vehicle`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ vin: VIN_A, reason: 'x' })
      .expect(409);
    const done = await insert({ status: 'COMPLETED' });
    await dispatcher.agent
      .post(`/api/v1/appointments/${done.id}/remove-vehicle`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .send({ vin: VIN_A, reason: 'x' })
      .expect(409);
  });
});
