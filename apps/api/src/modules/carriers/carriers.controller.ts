import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { carrierListResponseSchema } from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

class CarrierListResponseDto extends createZodDto(carrierListResponseSchema) {}

/**
 * Firmy przewozowe – odczyt dla personelu (filtr tabeli awizacji). Zarządzanie firmami i OCP
 * (`/admin/carriers`) – etap E4.
 */
@ApiTags('carriers')
@ApiCookieAuth()
@Roles('DISPATCHER', 'GATE')
@Controller('carriers')
export class CarriersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Lista firm przewozowych (do filtrów)' })
  @ZodResponse({ type: CarrierListResponseDto, status: 200, description: 'Firmy' })
  list() {
    return this.prisma.carrierCompany.findMany({
      select: { id: true, name: true, status: true },
      orderBy: { name: 'asc' },
    });
  }
}
