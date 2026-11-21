import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@yardslot/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthService } from './health.service.js';

async function createService(queryRaw: () => Promise<unknown>) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      HealthService,
      { provide: ConfigService, useValue: { get: () => '1.2.3' } },
      { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
    ],
  }).compile();
  return moduleRef.get(HealthService);
}

describe('HealthService', () => {
  it('zwraca odpowiedź zgodną ze wspólnym schematem, gdy baza działa', async () => {
    const result = await (await createService(() => Promise.resolve([{ '?column?': 1 }]))).check();

    expect(healthResponseSchema.parse(result)).toEqual(result);
    expect(result.status).toBe('ok');
    expect(result.checks.database).toBe('up');
    expect(result.version).toBe('1.2.3');
  });

  it('zgłasza status degraded, gdy baza nie odpowiada', async () => {
    const service = await createService(() => Promise.reject(new Error('ECONNREFUSED')));
    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(result.checks.database).toBe('down');
  });
});
