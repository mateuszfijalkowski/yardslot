import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HealthResponse } from '@yardslot/shared';
import type { Env } from '../../config/env.js';

@Injectable()
export class HealthService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Na razie liveness procesu. W E1 dojdzie sprawdzenie PostgreSQL i Redisa (status `degraded`). */
  check(): HealthResponse {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      version: this.config.get('APP_VERSION', { infer: true }),
    };
  }
}
