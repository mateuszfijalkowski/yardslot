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
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { CurrentUser, ReqMeta, Roles } from '../auth/decorators.js';
import { toClosureResponse, toYardResponse } from './yard.mapper.js';
import {
  ClosureIdParamDto,
  ClosureListQueryDto,
  ClosureListResponseDto,
  ClosureRequestDto,
  ClosureResponseDto,
  UpdateOperatingHoursRequestDto,
  UpdateYardRequestDto,
  YardIdParamDto,
  YardImpactQueryDto,
  YardImpactResponseDto,
  YardListResponseDto,
  YardResponseDto,
} from './yards.dto.js';
import { YardsService } from './yards.service.js';

/** Odczyt konfiguracji placu przez personel (kalendarz dyspozytora i bramy pokazuje blokady). */
@ApiTags('yards')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Wymagane zalogowanie' })
@ApiForbiddenResponse({ description: 'Brak roli personelu' })
@Roles('DISPATCHER', 'GATE')
@Controller('yards')
export class YardsController {
  constructor(private readonly yards: YardsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista placów z regułami i godzinami pracy' })
  @ZodResponse({ type: YardListResponseDto, status: 200, description: 'Place' })
  async list() {
    return (await this.yards.list()).map(toYardResponse);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Plac: reguły dostępności i godziny pracy' })
  @ZodResponse({ type: YardResponseDto, status: 200, description: 'Plac' })
  @ApiNotFoundResponse({ description: 'Nie ma takiego placu' })
  async get(@Param() { id }: YardIdParamDto) {
    return toYardResponse(await this.yards.get(id));
  }

  @Get(':id/closures')
  @ApiOperation({ summary: 'Blokady placu (opcjonalnie nachodzące na zakres from–to)' })
  @ZodResponse({ type: ClosureListResponseDto, status: 200, description: 'Blokady' })
  async closures(@Param() { id }: YardIdParamDto, @Query() query: ClosureListQueryDto) {
    return (await this.yards.listClosures(id, query)).map(toClosureResponse);
  }
}

/** Zmiany konfiguracji placu – tylko administrator, każda zmiana w logu audytu. */
@ApiTags('admin')
@ApiCookieAuth()
@ApiSecurity('csrf')
@ApiUnauthorizedResponse({ description: 'Wymagane zalogowanie' })
@ApiForbiddenResponse({ description: 'Tylko administrator / brak tokenu CSRF' })
@Roles('ADMIN')
@Controller('admin/yards')
export class AdminYardsController {
  constructor(private readonly yards: YardsService) {}

  @Patch(':id')
  @ApiOperation({
    summary: 'Zmiana danych i reguł placu',
    description:
      'Dowolny podzbiór reguł (limity, czasy obsługi, horyzont…). Spójność sprawdzana po scaleniu ' +
      'z obecnymi wartościami. Istniejące awizacje nie są zmieniane.',
  })
  @ZodResponse({ type: YardResponseDto, status: 200, description: 'Plac po zmianie' })
  async update(
    @Param() { id }: YardIdParamDto,
    @Body() dto: UpdateYardRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toYardResponse(await this.yards.update(id, dto, user, meta));
  }

  @Put(':id/operating-hours')
  @ApiOperation({ summary: 'Godziny pracy na cały tydzień (jedno okno na dzień)' })
  @ZodResponse({ type: YardResponseDto, status: 200, description: 'Plac po zmianie' })
  async replaceOperatingHours(
    @Param() { id }: YardIdParamDto,
    @Body() dto: UpdateOperatingHoursRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toYardResponse(await this.yards.replaceOperatingHours(id, dto, user, meta));
  }

  @Get(':id/impact')
  @ApiOperation({
    summary: 'Podgląd wpływu blokady',
    description:
      'Aktywne awizacje (do weryfikacji, potwierdzone, na placu) nachodzące na przedział – ' +
      'admin widzi je przed dodaniem blokady. Blokada nie anuluje awizacji automatycznie.',
  })
  @ZodResponse({ type: YardImpactResponseDto, status: 200, description: 'Kolidujące awizacje' })
  impact(@Param() { id }: YardIdParamDto, @Query() query: YardImpactQueryDto) {
    return this.yards.impact(id, query);
  }

  @Post(':id/closures')
  @ApiOperation({ summary: 'Nowa blokada (dzień wolny, przerwa techniczna…)' })
  @ZodResponse({ type: ClosureResponseDto, status: 201, description: 'Utworzona blokada' })
  async createClosure(
    @Param() { id }: YardIdParamDto,
    @Body() dto: ClosureRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toClosureResponse(await this.yards.createClosure(id, dto, user, meta));
  }

  @Delete(':id/closures/:closureId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Usunięcie blokady' })
  @ApiNoContentResponse({ description: 'Usunięto' })
  @ApiNotFoundResponse({ description: 'Nie ma takiej blokady' })
  async deleteClosure(
    @Param() { id, closureId }: ClosureIdParamDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.yards.deleteClosure(id, closureId, user, meta);
  }
}
