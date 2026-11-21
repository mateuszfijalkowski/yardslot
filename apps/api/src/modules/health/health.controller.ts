import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { HealthResponseDto } from './health.dto.js';
import { Public } from '../auth/decorators.js';
import { HealthService } from './health.service.js';

/** `GET /api/health` – bez wersji w ścieżce, używany przez Docker healthcheck i monitoring. */
@ApiTags('health')
@Public()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Stan aplikacji' })
  @ZodResponse({ type: HealthResponseDto, status: 200, description: 'Aplikacja działa' })
  check() {
    return this.health.check();
  }
}
