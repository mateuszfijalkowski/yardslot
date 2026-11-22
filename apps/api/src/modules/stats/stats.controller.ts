import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { statsQuerySchema, statsSummaryResponseSchema } from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/decorators.js';
import { StatsService } from './stats.service.js';

class StatsQueryDto extends createZodDto(statsQuerySchema) {}
class StatsSummaryResponseDto extends createZodDto(statsSummaryResponseSchema) {}

/** Panel statystyk – administrator i dyspozytor. */
@ApiTags('stats')
@ApiCookieAuth()
@Roles('DISPATCHER')
@Controller('stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Statystyki placu za zakres dni',
    description:
      'Awizacje dziennie wg typu, mapa obłożenia (dzień tygodnia × godzina), punktualność, ' +
      'top przewoźnicy, średnia liczba aut, wyprzedzenie rezerwacji. Dni w strefie placu, ' +
      `maks. 366 dni. Wynik w krótkim cache (\`STATS_CACHE_TTL_SECONDS\`).`,
  })
  @ZodResponse({ type: StatsSummaryResponseDto, status: 200, description: 'Statystyki' })
  summary(@Query() query: StatsQueryDto) {
    return this.stats.summary(query);
  }
}
