import { Body, Controller, Delete, Get, Header, Param, Patch, Res } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { ClockService } from '../../common/clock/clock.js';
import type { RequestMeta } from '../auth/auth.types.js';
import { Public, ReqMeta } from '../auth/decorators.js';
import { appointmentIcs } from './appointment-ics.js';
import { toManageResponse } from './appointment.mapper.js';
import {
  GuestUpdateAppointmentRequestDto,
  ManageAppointmentResponseDto,
  ManageTokenParamDto,
} from './appointments.dto.js';
import { AppointmentsService } from './appointments.service.js';

const VIEW = {
  type: ManageAppointmentResponseDto,
  status: 200,
  description: 'Awizacja widziana przez link zarządzania',
} as const;

/**
 * Zarządzanie awizacją przez link z maila (gość bez konta). Token: 32 losowe bajty, w bazie
 * tylko SHA-256, z wygaśnięciem (7 dni po końcu awizacji). Limit żądań chroni przed zgadywaniem.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public/appointments/manage')
export class ManageAppointmentController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly clock: ClockService,
  ) {}

  @Get(':token')
  @ApiOperation({ summary: 'Podgląd awizacji przez link zarządzania' })
  @ZodResponse(VIEW)
  @ApiNotFoundResponse({ description: 'Nieznany link' })
  @ApiGoneResponse({ description: 'Link wygasł (`LINK_EXPIRED`)' })
  async view(@Param() { token }: ManageTokenParamDto) {
    return toManageResponse(await this.appointments.getByManageToken(token), this.clock.now());
  }

  @Patch(':token')
  @ApiOperation({
    summary: 'Uzupełnienie VIN-ów / kierowcy, przełożenie (gość)',
    description:
      'VIN-y, kierowca i rejestracje – do przyjazdu. Zmiana terminu lub liczby aut – do ' +
      '`cancellationCutoffHours` przed startem, z kontrolą dostępności w transakcji (409 + propozycje). ' +
      'Przełożenie potwierdzonej awizacji wraca do weryfikacji dyspozytora.',
  })
  @ZodResponse(VIEW)
  @ApiConflictResponse({ description: 'Termin niedostępny, minął termin zmian lub zły status' })
  async update(
    @Param() { token }: ManageTokenParamDto,
    @Body() dto: GuestUpdateAppointmentRequestDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    const updated = await this.appointments.updateByGuest(token, dto, meta);
    return toManageResponse(updated, this.clock.now());
  }

  @Delete(':token')
  @ApiOperation({
    summary: 'Anulowanie awizacji przez gościa',
    description: 'Do `cancellationCutoffHours` przed startem. Zwraca awizację po anulowaniu.',
  })
  @ZodResponse(VIEW)
  @ApiConflictResponse({ description: 'Minął termin anulowania lub zły status' })
  async cancel(@Param() { token }: ManageTokenParamDto, @ReqMeta() meta: RequestMeta) {
    const cancelled = await this.appointments.cancelByGuest(token, meta);
    return toManageResponse(cancelled, this.clock.now());
  }

  @Get(':token/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Plik .ics („Dodaj do kalendarza”)' })
  @ApiProduces('text/calendar')
  @ApiOkResponse({ description: 'Wydarzenie iCalendar (RFC 5545)' })
  async ics(@Param() { token }: ManageTokenParamDto, @Res({ passthrough: true }) res: Response) {
    const appointment = await this.appointments.getByManageToken(token);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${appointment.referenceNumber}.ics"`,
    );
    return appointmentIcs(appointment, appointment.yard, this.clock.now());
  }
}
