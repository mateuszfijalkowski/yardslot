import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@yardslot/shared';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('zwraca odpowiedź zgodną ze wspólnym schematem', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: ConfigService, useValue: { get: () => '1.2.3' } },
      ],
    }).compile();

    const result = moduleRef.get(HealthService).check();

    expect(healthResponseSchema.parse(result)).toEqual(result);
    expect(result.status).toBe('ok');
    expect(result.version).toBe('1.2.3');
  });
});
