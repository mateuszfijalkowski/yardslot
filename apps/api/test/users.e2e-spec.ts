import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, loginAs } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { at, createCarrierCompany, createYard, localDay } from './fixtures.js';

describe('Panel admina – konta i podgląd wpływu blokady (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let admin: Awaited<ReturnType<typeof loginAs>>;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await loginAs(app, prisma, 'ADMIN');
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (url: string, body: object = {}) =>
    admin.agent.post(`/api/v1/admin/users${url}`).set('X-CSRF-Token', admin.csrf).send(body);
  const patch = (url: string, body: object) =>
    admin.agent.patch(`/api/v1/admin/users${url}`).set('X-CSRF-Token', admin.csrf).send(body);

  it('tylko administrator', async () => {
    const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
    await dispatcher.agent.get('/api/v1/admin/users').expect(403);
  });

  it('nowe konto: hasło tymczasowe zwracane raz, logowanie wymusza zmianę hasła', async () => {
    const res = await post('', {
      email: 'Nowa.Osoba@Example.com',
      firstName: 'Nowa',
      lastName: 'Osoba',
      role: 'GATE',
    }).expect(201);
    expect(res.body.user).toMatchObject({
      email: 'nowa.osoba@example.com',
      role: 'GATE',
      mustChangePassword: true,
    });
    expect(res.body.temporaryPassword).toMatch(/^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/);

    const session = await login(app, 'nowa.osoba@example.com', res.body.temporaryPassword);
    await session.agent.get('/api/v1/appointments').expect(403);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'admin.user.created' } });
    expect(JSON.stringify(audit)).not.toContain(res.body.temporaryPassword);
  });

  it('zajęty e-mail → 409; przewoźnik bez firmy → 422', async () => {
    const existing = await createUser(prisma, 'DISPATCHER');
    await post('', { email: existing.email, firstName: 'A', lastName: 'B', role: 'GATE' }).expect(
      409,
    );
    const res = await post('', {
      email: 'kierowca@example.com',
      firstName: 'A',
      lastName: 'B',
      role: 'CARRIER',
    }).expect(422);
    expect(res.body.details).toEqual([expect.objectContaining({ path: 'carrierCompanyId' })]);
  });

  it('zmiana roli unieważnia sesje konta', async () => {
    const target = await createUser(prisma, 'DISPATCHER');
    const session = await login(app, target.email);
    await session.agent.get('/api/v1/appointments').expect(200);

    const res = await patch(`/${target.id}`, { role: 'GATE' }).expect(200);
    expect(res.body.role).toBe('GATE');
    await session.agent.get('/api/v1/auth/me').expect(401);
  });

  it('nie można wyłączyć siebie ani odebrać roli ostatniemu administratorowi', async () => {
    await patch(`/${admin.user.id}`, { isActive: false }).expect(409);
    await patch(`/${admin.user.id}`, { role: 'DISPATCHER' }).expect(409);

    const second = await createUser(prisma, 'ADMIN');
    await patch(`/${second.id}`, { isActive: false }).expect(200);
    // Teraz `admin` jest jedynym aktywnym – jego rolę chroni też reguła „własne konto”.
    const other = await loginAs(app, prisma, 'ADMIN');
    await other.agent
      .patch(`/api/v1/admin/users/${other.user.id}`)
      .set('X-CSRF-Token', other.csrf)
      .send({ firstName: 'Zmienione' })
      .expect(200);
  });

  it('reset hasła: stare hasło przestaje działać, blokada zdjęta', async () => {
    const target = await createUser(prisma, 'DISPATCHER');
    await prisma.user.update({
      where: { id: target.id },
      data: { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 3_600_000) },
    });
    const list = await admin.agent.get('/api/v1/admin/users?role=DISPATCHER').expect(200);
    expect(list.body.items[0].lockedUntil).not.toBeNull();

    const res = await post(`/${target.id}/reset-password`).expect(200);
    expect(res.body.user).toMatchObject({ lockedUntil: null, mustChangePassword: true });
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: target.email, password: 'Testowe-haslo-123!' })
      .expect(401);
    await login(app, target.email, res.body.temporaryPassword);
  });

  it('lista: filtr roli i wyszukiwarka', async () => {
    await createUser(prisma, 'GATE', { email: 'brama.test@example.com' });
    await createUser(prisma, 'DISPATCHER');
    const res = await admin.agent.get('/api/v1/admin/users?q=brama.test').expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].role).toBe('GATE');
  });

  it('podgląd wpływu blokady: aktywne awizacje w przedziale', async () => {
    const yard = await createYard(prisma);
    const company = await createCarrierCompany(prisma);
    const day = localDay(3);
    const base = {
      yardId: yard.id,
      carrierCompanyId: company.id,
      type: 'DELIVERY' as const,
      vehicleCount: 1,
      documentNumber: 'WZ/1',
      truckPlate: 'WX1111A',
      contactName: 'Anna Testowa',
      contactEmail: 'anna@example.com',
    };
    await prisma.appointment.createMany({
      data: [
        {
          ...base,
          referenceNumber: 'YS-T-1',
          status: 'CONFIRMED',
          startAt: at(day, '10:00'),
          endAt: at(day, '10:30'),
          checkInCode: 'IMPACT01',
        },
        {
          ...base,
          referenceNumber: 'YS-T-2',
          status: 'CANCELLED',
          startAt: at(day, '10:00'),
          endAt: at(day, '10:30'),
          checkInCode: 'IMPACT02',
        },
        {
          ...base,
          referenceNumber: 'YS-T-3',
          status: 'CONFIRMED',
          startAt: at(day, '14:00'),
          endAt: at(day, '14:30'),
          checkInCode: 'IMPACT03',
        },
      ],
    });
    const res = await admin.agent
      .get(`/api/v1/admin/yards/${yard.id}/impact`)
      .query({ from: at(day, '09:00').toISOString(), to: at(day, '12:00').toISOString() })
      .expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].referenceNumber).toBe('YS-T-1');
  });
});
