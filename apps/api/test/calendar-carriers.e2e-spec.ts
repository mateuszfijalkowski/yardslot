import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { loginAs } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

describe('Kalendarz personelu i lista przewoźników (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let yardId: string;
  let companyId: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    yardId = (await createYard(prisma)).id;
    companyId = (await createCarrierCompany(prisma, { name: 'Fikcyjny Transport' })).id;
  });

  afterAll(async () => {
    await app.close();
  });

  async function insert(
    day: string,
    time: string,
    status: string,
    extra: Record<string, unknown> = {},
  ) {
    const n = await prisma.appointment.count();
    const startAt = at(day, time);
    return prisma.appointment.create({
      data: {
        referenceNumber: `YS-CAL-${n}`,
        yardId,
        type: 'DELIVERY',
        status: status as never,
        startAt,
        endAt: new Date(startAt.getTime() + 30 * 60_000),
        vehicleCount: 2,
        documentNumber: 'WZ/1',
        truckPlate: 'WX12345',
        contactName: 'Jan Testowy',
        contactEmail: 'jan@example.com',
        carrierCompanyId: companyId,
        checkInCode: `CAL${String(n).padStart(5, '0')}`,
        ...extra,
      },
    });
  }

  it('GET /appointments/calendar: zakres dni, bez odrzuconych/anulowanych domyślnie', async () => {
    const day = localDay(3);
    const confirmed = await insert(day, '10:00', 'CONFIRMED');
    const pending = await insert(day, '12:00', 'PENDING_VERIFICATION');
    await insert(day, '14:00', 'CANCELLED');
    await insert(localDay(10), '10:00', 'CONFIRMED'); // poza zakresem

    const { agent } = await loginAs(app, prisma, 'DISPATCHER');
    const res = await agent
      .get('/api/v1/appointments/calendar')
      .query({ from: day, to: day })
      .expect(200);
    expect(res.body.map((a: { id: string }) => a.id)).toEqual([confirmed.id, pending.id]);
    expect(res.body[0]).toEqual({
      id: confirmed.id,
      referenceNumber: confirmed.referenceNumber,
      type: 'DELIVERY',
      status: 'CONFIRMED',
      startAt: at(day, '10:00').toISOString(),
      endAt: at(day, '10:30').toISOString(),
      vehicleCount: 2,
      truckPlate: 'WX12345',
      company: 'Fikcyjny Transport',
    });
    // Lekka odpowiedź – bez danych kontaktowych.
    expect(JSON.stringify(res.body)).not.toContain('jan@example.com');

    const all = await agent
      .get('/api/v1/appointments/calendar')
      .query({ from: day, to: day, includeInactive: 'true' })
      .expect(200);
    expect(all.body).toHaveLength(3);

    await agent
      .get('/api/v1/appointments/calendar')
      .query({ from: day, to: localDay(80) })
      .expect(422);
  });

  it('GET /carriers: lista firm dla personelu, przewoźnik bez dostępu', async () => {
    await prisma.carrierCompany.create({
      data: {
        name: 'Przykładowy Transport',
        nip: '1234563218',
        contractValidUntil: new Date('2027-12-31'),
        ocpInsurer: 'Fikcyjne TU',
        ocpPolicyNumber: 'OCP/1',
        ocpSumInsured: 500000,
        ocpValidUntil: new Date('2027-12-31'),
        contactEmail: 'biuro@example.com',
        phone: '+48 500 000 000',
      },
    });
    const gate = await loginAs(app, prisma, 'GATE');
    const res = await gate.agent.get('/api/v1/carriers').expect(200);
    expect(res.body).toEqual([
      { id: companyId, name: 'Fikcyjny Transport', status: 'ACTIVE' },
      { id: expect.any(String), name: 'Przykładowy Transport', status: 'ACTIVE' },
    ]);

    const carrier = await loginAs(app, prisma, 'CARRIER');
    await carrier.agent.get('/api/v1/carriers').expect(403);
    await request(app.getHttpServer()).get('/api/v1/carriers').expect(401);
  });
});
