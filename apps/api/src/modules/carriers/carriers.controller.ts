import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  carrierCompanyResponseSchema,
  carrierListResponseSchema,
  createCarrierCompanyRequestSchema,
  driverRequestSchema,
  driverResponseSchema,
  truckRequestSchema,
  truckResponseSchema,
  updateCarrierCompanyRequestSchema,
  uuidSchema,
} from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { CurrentUser, ReqMeta, Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CarriersService } from './carriers.service.js';

class CarrierListResponseDto extends createZodDto(carrierListResponseSchema) {}
class CarrierCompanyResponseDto extends createZodDto(carrierCompanyResponseSchema) {}
class CarrierCompanyListResponseDto extends createZodDto(z.array(carrierCompanyResponseSchema)) {}
class CreateCarrierCompanyRequestDto extends createZodDto(createCarrierCompanyRequestSchema) {}
class UpdateCarrierCompanyRequestDto extends createZodDto(updateCarrierCompanyRequestSchema) {}
class DriverRequestDto extends createZodDto(driverRequestSchema) {}
class DriverResponseDto extends createZodDto(driverResponseSchema) {}
class DriverListResponseDto extends createZodDto(z.array(driverResponseSchema)) {}
class TruckRequestDto extends createZodDto(truckRequestSchema) {}
class TruckResponseDto extends createZodDto(truckResponseSchema) {}
class TruckListResponseDto extends createZodDto(z.array(truckResponseSchema)) {}
class IdParamDto extends createZodDto(z.object({ id: uuidSchema })) {}

const COMPANY = { type: CarrierCompanyResponseDto, status: 200, description: 'Firma' } as const;

/** Firmy przewozowe – lista do filtrów dla personelu. */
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

/** Zarządzanie firmami przewozowymi, umowami i OCP (admin). */
@ApiTags('admin')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('ADMIN')
@Controller('admin/carriers')
export class AdminCarriersController {
  constructor(private readonly carriers: CarriersService) {}

  @Get()
  @ApiOperation({
    summary: 'Firmy z oceną uprawnień (umowa, OCP, ostrzeżenia 14 dni)',
  })
  @ZodResponse({ type: CarrierCompanyListResponseDto, status: 200, description: 'Firmy' })
  list() {
    return this.carriers.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Szczegóły firmy' })
  @ZodResponse(COMPANY)
  async get(@Param() { id }: IdParamDto) {
    return this.carriers.toResponse(await this.carriers.get(id));
  }

  @Post()
  @ApiOperation({ summary: 'Nowa firma przewozowa' })
  @ZodResponse({ type: CarrierCompanyResponseDto, status: 201, description: 'Utworzono' })
  @ApiConflictResponse({ description: 'NIP już istnieje' })
  create(
    @Body() dto: CreateCarrierCompanyRequestDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.carriers.create(dto, actor, meta);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Zmiana danych firmy (umowa, OCP, status)',
    description: 'Zawieszenie (`SUSPENDED`) blokuje nowe rezerwacje przewoźnika.',
  })
  @ZodResponse(COMPANY)
  update(
    @Param() { id }: IdParamDto,
    @Body() dto: UpdateCarrierCompanyRequestDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.carriers.update(id, dto, actor, meta);
  }
}

/** Panel przewoźnika: dane własnej firmy, kierowcy i lawety (tylko własne – IDOR → 404). */
@ApiTags('carrier')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('CARRIER')
@Controller('carrier')
export class CarrierPanelController {
  constructor(private readonly carriers: CarriersService) {}

  @Get('company')
  @ApiOperation({ summary: 'Moja firma: status, umowa, OCP i ostrzeżenia' })
  @ZodResponse(COMPANY)
  company(@CurrentUser() user: AuthUser) {
    return this.carriers.ownCompany(user);
  }

  @Get('drivers')
  @ApiOperation({ summary: 'Zapisani kierowcy' })
  @ZodResponse({ type: DriverListResponseDto, status: 200, description: 'Kierowcy' })
  drivers(@CurrentUser() user: AuthUser) {
    return this.carriers.listDrivers(user);
  }

  @Post('drivers')
  @ApiOperation({ summary: 'Nowy kierowca' })
  @ZodResponse({ type: DriverResponseDto, status: 201, description: 'Dodano' })
  createDriver(@CurrentUser() user: AuthUser, @Body() dto: DriverRequestDto) {
    return this.carriers.createDriver(user, dto);
  }

  @Put('drivers/:id')
  @ApiOperation({ summary: 'Zmiana danych kierowcy' })
  @ZodResponse({ type: DriverResponseDto, status: 200, description: 'Zapisano' })
  updateDriver(
    @CurrentUser() user: AuthUser,
    @Param() { id }: IdParamDto,
    @Body() dto: DriverRequestDto,
  ) {
    return this.carriers.updateDriver(user, id, dto);
  }

  @Delete('drivers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Usunięcie kierowcy' })
  @ApiNoContentResponse({ description: 'Usunięto' })
  async deleteDriver(@CurrentUser() user: AuthUser, @Param() { id }: IdParamDto) {
    await this.carriers.deleteDriver(user, id);
  }

  @Get('trucks')
  @ApiOperation({ summary: 'Zapisane lawety' })
  @ZodResponse({ type: TruckListResponseDto, status: 200, description: 'Lawety' })
  trucks(@CurrentUser() user: AuthUser) {
    return this.carriers.listTrucks(user);
  }

  @Post('trucks')
  @ApiOperation({ summary: 'Nowa laweta' })
  @ZodResponse({ type: TruckResponseDto, status: 201, description: 'Dodano' })
  createTruck(@CurrentUser() user: AuthUser, @Body() dto: TruckRequestDto) {
    return this.carriers.createTruck(user, dto);
  }

  @Put('trucks/:id')
  @ApiOperation({ summary: 'Zmiana danych lawety' })
  @ZodResponse({ type: TruckResponseDto, status: 200, description: 'Zapisano' })
  updateTruck(
    @CurrentUser() user: AuthUser,
    @Param() { id }: IdParamDto,
    @Body() dto: TruckRequestDto,
  ) {
    return this.carriers.updateTruck(user, id, dto);
  }

  @Delete('trucks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Usunięcie lawety' })
  @ApiNoContentResponse({ description: 'Usunięto' })
  async deleteTruck(@CurrentUser() user: AuthUser, @Param() { id }: IdParamDto) {
    await this.carriers.deleteTruck(user, id);
  }
}
