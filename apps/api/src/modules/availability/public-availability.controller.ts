import { Controller, Get, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  availabilityQuerySchema,
  availabilityResponseSchema,
  slotsQuerySchema,
  slotsResponseSchema,
} from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Public } from '../auth/decorators.js';
import { toPublicYardResponse } from '../yards/yard.mapper.js';
import { PublicYardResponseDto } from '../yards/yards.dto.js';
import { YardsService } from '../yards/yards.service.js';
import { AvailabilityService } from './availability.service.js';

class AvailabilityQueryDto extends createZodDto(availabilityQuerySchema) {}
class AvailabilityResponseDto extends createZodDto(availabilityResponseSchema) {}
class SlotsQueryDto extends createZodDto(slotsQuerySchema) {}
class SlotsResponseDto extends createZodDto(slotsResponseSchema) {}

/** Publiczny kalendarz dostępności – bez danych osobowych innych rezerwacji. */
@ApiTags('public')
@Public()
@Controller('public')
export class PublicAvailabilityController {
  constructor(
    private readonly yards: YardsService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get('yard')
  @ApiOperation({ summary: 'Informacje o placu dla formularza rezerwacji' })
  @ZodResponse({ type: PublicYardResponseDto, status: 200, description: 'Plac' })
  @ApiNotFoundResponse({ description: 'Plac nie został skonfigurowany' })
  async yard() {
    return toPublicYardResponse(await this.yards.resolvePublic());
  }

  @Get('availability')
  @ApiOperation({
    summary: 'Poziomy zajętości dni (widok miesiąca / tygodnia)',
    description:
      '`free` / `limited` (≥ 70% pojemności) / `full` (brak startu dla tej liczby aut) / ' +
      '`closed` (nieczynne, zablokowane lub poza zakresem rezerwacji). Maks. 62 dni.',
  })
  @ZodResponse({
    type: AvailabilityResponseDto,
    status: 200,
    description: 'Dni z poziomem zajętości',
  })
  async days(@Query() query: AvailabilityQueryDto) {
    return this.availability.getAvailability(await this.yards.resolvePublic(query.yardId), query);
  }

  @Get('availability/slots')
  @ApiOperation({ summary: 'Możliwe godziny startu w danym dniu dla podanej liczby aut' })
  @ZodResponse({ type: SlotsResponseDto, status: 200, description: 'Wolne godziny startu' })
  async slots(@Query() query: SlotsQueryDto) {
    return this.availability.getSlots(await this.yards.resolvePublic(query.yardId), query);
  }
}
