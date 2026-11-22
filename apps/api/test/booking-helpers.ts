import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createUser, login, type Session } from './auth-helpers.js';
import { createCarrierCompany } from './fixtures.js';

/** Treść rezerwacji przewoźnika (dane kontaktowe i firma pochodzą z konta). */
export function bookingBody(startAt: Date, overrides: Record<string, unknown> = {}) {
  return {
    type: 'DELIVERY',
    startAt: startAt.toISOString(),
    vehicleCount: 1,
    documentNumber: 'WZ/2026/00001',
    truckPlate: 'WX 1234A',
    ...overrides,
  };
}

export type CarrierSession = Session & {
  company: Awaited<ReturnType<typeof createCarrierCompany>>;
  user: Awaited<ReturnType<typeof createUser>>;
};

/** Firma przewozowa (domyślnie z ważną umową i OCP) + zalogowany użytkownik tej firmy. */
export async function carrierSession(
  app: NestExpressApplication,
  prisma: PrismaService,
  company?: CarrierSession['company'],
): Promise<CarrierSession> {
  const c = company ?? (await createCarrierCompany(prisma));
  const user = await createUser(prisma, 'CARRIER', { carrierCompanyId: c.id });
  return { company: c, user, ...(await login(app, user.email)) };
}

/** `POST /carrier/appointments` w imieniu zalogowanego przewoźnika. */
export function bookAs(session: Session, startAt: Date, overrides: Record<string, unknown> = {}) {
  return session.agent
    .post('/api/v1/carrier/appointments')
    .set('X-CSRF-Token', session.csrf)
    .send(bookingBody(startAt, overrides));
}
