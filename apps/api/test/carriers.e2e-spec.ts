import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, loginAs } from './auth-helpers.js';
import { createTestApp, TestClock } from './create-test-app.js';
import { resetDatabase } from './db.js';
import { flushAsync, InMemoryMailQueue } from './fakes.js';
import { at, createCarrierCompany, createYard, localDay, randomNip } from './fixtures.js';

const DAY = 86_400_000;

function booking(startAt: Date, overrides: Record<string, unknown> = {}) {
  return {
    type: 'DELIVERY',
    startAt: startAt.toISOString(),
    vehicleCount: 1,
    documentNumber: 'WZ/CARRIER/1',
    truckPlate: 'WX 7777C',
    ...overrides,
  };
}

describe('Przewoźnicy z kontem (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const clock = new TestClock();
  const queue = new InMemoryMailQueue();

  beforeAll(async () => {
    app = await createTestApp({ clock, mailQueue: queue });
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    clock.set(null);
    queue.clear();
    await resetDatabase(prisma);
    await createYard(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  async function carrierSession(company?: Awaited<ReturnType<typeof createCarrierCompany>>) {
    const c = company ?? (await createCarrierCompany(prisma));
    const user = await createUser(prisma, 'CARRIER', { carrierCompanyId: c.id });
    return { company: c, user, ...(await login(app, user.email)) };
  }

  describe('rezerwacja', () => {
    it('ważna umowa i OCP → od razu CONFIRMED, kontakt z konta, mail z potwierdzeniem', async () => {
      const s = await carrierSession();
      const res = await s.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', s.csrf)
        .send(booking(at(localDay(3), '10:00')))
        .expect(201);
      expect(res.body).toMatchObject({
        status: 'CONFIRMED',
        contactEmail: s.user.email,
        carrierCompany: { id: s.company.id },
      });
      await flushAsync();
      expect(queue.templatesFor(res.body.id)).toContain('CONFIRMED');
    });

    it('wygasłe OCP → 409 CARRIER_NOT_ELIGIBLE z powodem', async () => {
      const company = await createCarrierCompany(prisma, {
        ocpValidUntil: new Date(Date.now() - DAY),
      });
      const s = await carrierSession(company);
      const res = await s.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', s.csrf)
        .send(booking(at(localDay(3), '10:00')))
        .expect(409);
      expect(res.body).toMatchObject({
        code: 'CARRIER_NOT_ELIGIBLE',
        details: { problems: ['OCP_EXPIRED'] },
      });
      expect(res.body.message).toContain('OCP');
      expect(await prisma.appointment.count()).toBe(0);
    });

    it('OCP ważne dziś, ale nie w dniu awizacji → blokada; firma zawieszona → blokada', async () => {
      const shortOcp = await createCarrierCompany(prisma, {
        ocpValidUntil: new Date(Date.now() + 2 * DAY),
      });
      const a = await carrierSession(shortOcp);
      await a.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', a.csrf)
        .send(booking(at(localDay(5), '10:00')))
        .expect(409);

      const suspended = await createCarrierCompany(prisma, { status: 'SUSPENDED' });
      const b = await carrierSession(suspended);
      const res = await b.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', b.csrf)
        .send(booking(at(localDay(3), '10:00')))
        .expect(409);
      expect(res.body.details.problems).toEqual(['SUSPENDED']);
    });
  });

  describe('własność zasobów (IDOR)', () => {
    it('przewoźnik nie widzi ani nie zmienia awizacji innej firmy (404)', async () => {
      const a = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma A' }));
      const b = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma B' }));
      const created = await a.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', a.csrf)
        .send(booking(at(localDay(3), '10:00')))
        .expect(201);
      const id = created.body.id as string;

      await b.agent.get(`/api/v1/carrier/appointments/${id}`).expect(404);
      await b.agent
        .patch(`/api/v1/carrier/appointments/${id}`)
        .set('X-CSRF-Token', b.csrf)
        .send({ driverName: 'Obcy Kierowca' })
        .expect(404);
      await b.agent
        .post(`/api/v1/carrier/appointments/${id}/cancel`)
        .set('X-CSRF-Token', b.csrf)
        .send({})
        .expect(404);
      const listB = await b.agent.get('/api/v1/carrier/appointments').expect(200);
      expect(listB.body.total).toBe(0);
      // Filtr carrierCompanyId w zapytaniu nie pozwala podejrzeć obcej firmy.
      const sneaky = await b.agent
        .get(`/api/v1/carrier/appointments?carrierCompanyId=${a.company.id}`)
        .expect(200);
      expect(sneaky.body.total).toBe(0);

      const listA = await a.agent.get('/api/v1/carrier/appointments').expect(200);
      expect(listA.body.items.map((i: { id: string }) => i.id)).toEqual([id]);
      // Panel personelu jest dla przewoźnika niedostępny.
      await a.agent.get('/api/v1/appointments').expect(403);
    });

    it('kierowcy i lawety: CRUD własnych, obce → 404', async () => {
      const a = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma A' }));
      const b = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma B' }));
      const driver = await a.agent
        .post('/api/v1/carrier/drivers')
        .set('X-CSRF-Token', a.csrf)
        .send({ name: 'Piotr Kierowca', phone: '+48 600 100 200' })
        .expect(201);
      const truck = await a.agent
        .post('/api/v1/carrier/trucks')
        .set('X-CSRF-Token', a.csrf)
        .send({ truckPlate: 'wx 1234a', trailerPlate: '' })
        .expect(201);
      expect(truck.body).toMatchObject({ truckPlate: 'WX1234A', trailerPlate: null });

      await b.agent
        .put(`/api/v1/carrier/drivers/${driver.body.id}`)
        .set('X-CSRF-Token', b.csrf)
        .send({ name: 'Przejęty', phone: '+48 600 000 000' })
        .expect(404);
      await b.agent
        .delete(`/api/v1/carrier/trucks/${truck.body.id}`)
        .set('X-CSRF-Token', b.csrf)
        .expect(404);
      expect((await b.agent.get('/api/v1/carrier/drivers').expect(200)).body).toEqual([]);

      await a.agent
        .delete(`/api/v1/carrier/drivers/${driver.body.id}`)
        .set('X-CSRF-Token', a.csrf)
        .expect(204);
      expect((await a.agent.get('/api/v1/carrier/drivers').expect(200)).body).toEqual([]);
    });
  });

  it('przełożenie przez przewoźnika zachowuje status; po terminie zmian → 409', async () => {
    const s = await carrierSession();
    const start = at(localDay(3), '10:00');
    const created = await s.agent
      .post('/api/v1/carrier/appointments')
      .set('X-CSRF-Token', s.csrf)
      .send(booking(start))
      .expect(201);
    const moved = await s.agent
      .patch(`/api/v1/carrier/appointments/${created.body.id}`)
      .set('X-CSRF-Token', s.csrf)
      .send({ startAt: at(localDay(4), '12:00').toISOString() })
      .expect(200);
    expect(moved.body.status).toBe('CONFIRMED');

    clock.set(new Date(at(localDay(4), '12:00').getTime() - 60 * 60_000));
    await s.agent
      .patch(`/api/v1/carrier/appointments/${created.body.id}`)
      .set('X-CSRF-Token', s.csrf)
      .send({ startAt: at(localDay(5), '12:00').toISOString() })
      .expect(409);
  });

  it('plac wymaga zatwierdzenia: rezerwacja czeka na dyspozytora, przełożenie wraca do weryfikacji', async () => {
    await prisma.yard.updateMany({ data: { requireDispatcherApproval: true } });
    const s = await carrierSession();
    const created = await s.agent
      .post('/api/v1/carrier/appointments')
      .set('X-CSRF-Token', s.csrf)
      .send(booking(at(localDay(3), '10:00')))
      .expect(201);
    expect(created.body.status).toBe('PENDING_VERIFICATION');
    await flushAsync();
    expect(queue.templatesFor(created.body.id)).toEqual(['RECEIVED']);

    const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
    await dispatcher.agent
      .post(`/api/v1/appointments/${created.body.id}/approve`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .expect(200);
    const moved = await s.agent
      .patch(`/api/v1/carrier/appointments/${created.body.id}`)
      .set('X-CSRF-Token', s.csrf)
      .send({ startAt: at(localDay(4), '12:00').toISOString() })
      .expect(200);
    expect(moved.body.status).toBe('PENDING_VERIFICATION');
    // Zmiana danych bez nowego terminu nie cofa potwierdzenia.
    await dispatcher.agent
      .post(`/api/v1/appointments/${created.body.id}/approve`)
      .set('X-CSRF-Token', dispatcher.csrf)
      .expect(200);
    const edited = await s.agent
      .patch(`/api/v1/carrier/appointments/${created.body.id}`)
      .set('X-CSRF-Token', s.csrf)
      .send({ driverName: 'Piotr Kierowca' })
      .expect(200);
    expect(edited.body.status).toBe('CONFIRMED');
  });

  it('plik .ics: własna awizacja → kalendarz; obca → 404', async () => {
    const a = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma A' }));
    const b = await carrierSession(await createCarrierCompany(prisma, { name: 'Firma B' }));
    const created = await a.agent
      .post('/api/v1/carrier/appointments')
      .set('X-CSRF-Token', a.csrf)
      .send(booking(at(localDay(3), '10:00')))
      .expect(201);
    const ics = await a.agent
      .get(`/api/v1/carrier/appointments/${created.body.id}/ics`)
      .expect(200);
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.headers['content-disposition']).toContain(`${created.body.referenceNumber}.ics`);
    expect(ics.text).toContain(`UID:${created.body.id}@yardslot`);
    expect(ics.text).not.toContain(a.user.email);
    await b.agent.get(`/api/v1/carrier/appointments/${created.body.id}/ics`).expect(404);
  });

  it('moja firma: ostrzeżenie o OCP wygasającym w ciągu 14 dni', async () => {
    const company = await createCarrierCompany(prisma, {
      ocpValidUntil: new Date(Date.now() + 10 * DAY),
    });
    const s = await carrierSession(company);
    const res = await s.agent.get('/api/v1/carrier/company').expect(200);
    expect(res.body.eligibility).toMatchObject({ canBook: true, warnings: ['OCP_EXPIRING'] });
  });

  describe('admin: firmy przewozowe', () => {
    const body = (nip: string) => ({
      name: 'Nowa Fikcyjna Spedycja',
      nip,
      status: 'ACTIVE',
      contractValidUntil: localDay(200),
      ocpInsurer: 'Fikcyjne TU',
      ocpPolicyNumber: 'OCP/2026/7',
      ocpSumInsured: 750000,
      ocpValidUntil: localDay(200),
      contactEmail: 'Biuro@Example.com',
      phone: '+48 22 000 00 00',
    });

    it('tworzenie z walidacją NIP, duplikat → 409, zawieszenie blokuje rezerwacje', async () => {
      const admin = await loginAs(app, prisma, 'ADMIN');
      const post = (data: object) =>
        admin.agent.post('/api/v1/admin/carriers').set('X-CSRF-Token', admin.csrf).send(data);

      const invalid = await post(body('1234567890')).expect(422);
      expect(invalid.body.details[0].path).toBe('nip');
      const nip = randomNip();
      const created = await post(body(nip)).expect(201);
      expect(created.body).toMatchObject({
        nip,
        contactEmail: 'biuro@example.com',
        eligibility: { canBook: true },
        userCount: 0,
      });
      await post(body(nip)).expect(409);

      const company = await prisma.carrierCompany.findUniqueOrThrow({
        where: { id: created.body.id },
      });
      const s = await carrierSession(company);
      await admin.agent
        .patch(`/api/v1/admin/carriers/${company.id}`)
        .set('X-CSRF-Token', admin.csrf)
        .send({ status: 'SUSPENDED' })
        .expect(200);
      await s.agent
        .post('/api/v1/carrier/appointments')
        .set('X-CSRF-Token', s.csrf)
        .send(booking(at(localDay(3), '10:00')))
        .expect(409);
    });

    it('dyspozytor nie ma dostępu do zarządzania firmami', async () => {
      const dispatcher = await loginAs(app, prisma, 'DISPATCHER');
      await dispatcher.agent.get('/api/v1/admin/carriers').expect(403);
      await dispatcher.agent.get('/api/v1/carrier/company').expect(403);
    });
  });
});
