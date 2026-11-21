import type { NestExpressApplication } from '@nestjs/platform-express';
import type { UserRole } from '@yardslot/shared';
import request from 'supertest';
import { hashPassword } from '../src/common/security/password.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

export const TEST_PASSWORD = 'Testowe-haslo-123!';

let cachedHash: string | undefined;

/** Tworzy użytkownika testowego (hash liczony raz – argon2 jest celowo wolny). */
export async function createUser(
  prisma: PrismaService,
  role: UserRole,
  overrides: { email?: string; isActive?: boolean; carrierCompanyId?: string } = {},
) {
  cachedHash ??= await hashPassword(TEST_PASSWORD);
  return prisma.user.create({
    data: {
      email: overrides.email ?? `${role.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      passwordHash: cachedHash,
      firstName: 'Test',
      lastName: role,
      role,
      isActive: overrides.isActive ?? true,
      carrierCompanyId: overrides.carrierCompanyId ?? null,
    },
  });
}

export interface ParsedCookie {
  name: string;
  value: string;
  attributes: Record<string, string | true>;
}

export function parseSetCookies(
  header: string[] | string | undefined,
): Record<string, ParsedCookie> {
  const list = header === undefined ? [] : Array.isArray(header) ? header : [header];
  const result: Record<string, ParsedCookie> = {};
  for (const raw of list) {
    const [pair, ...attrs] = raw.split(';').map((p) => p.trim());
    const eq = pair!.indexOf('=');
    const name = pair!.slice(0, eq);
    const attributes: Record<string, string | true> = {};
    for (const attr of attrs) {
      const i = attr.indexOf('=');
      if (i === -1) attributes[attr.toLowerCase()] = true;
      else attributes[attr.slice(0, i).toLowerCase()] = attr.slice(i + 1);
    }
    result[name] = { name, value: decodeURIComponent(pair!.slice(eq + 1)), attributes };
  }
  return result;
}

export interface Session {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  cookies: Record<string, ParsedCookie>;
}

/** Loguje się agentem Supertest (przechowuje ciasteczka) i zwraca token CSRF. */
export async function login(
  app: NestExpressApplication,
  email: string,
  password = TEST_PASSWORD,
): Promise<Session> {
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post('/api/v1/auth/login').send({ email, password }).expect(200);
  const cookies = parseSetCookies(res.headers['set-cookie']);
  return { agent, csrf: cookies['ys_csrf']!.value, cookies };
}

/** Skrót: nowy użytkownik danej roli + zalogowana sesja. */
export async function loginAs(app: NestExpressApplication, prisma: PrismaService, role: UserRole) {
  const user = await createUser(prisma, role);
  return { user, ...(await login(app, user.email)) };
}
