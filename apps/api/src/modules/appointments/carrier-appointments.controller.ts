import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  carrierAppointmentListQuerySchema,
  carrierAppointmentRequestSchema,
  carrierUpdateAppointmentRequestSchema,
} from '@yardslot/shared';
import type { Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { CurrentUser, ReqMeta, Roles } from '../auth/decorators.js';
import { toAppointmentResponse } from './appointment.mapper.js';
import {
  AppointmentIdParamDto,
  AppointmentListResponseDto,
  AppointmentResponseDto,
  OptionalReasonRequestDto,
} from './appointments.dto.js';
import { AppointmentsService } from './appointments.service.js';

class CarrierAppointmentRequestDto extends createZodDto(carrierAppointmentRequestSchema) {}
class CarrierAppointmentListQueryDto extends createZodDto(carrierAppointmentListQuerySchema) {}
class CarrierUpdateAppointmentRequestDto extends createZodDto(
  carrierUpdateAppointmentRequestSchema,
) {}

const ONE = { type: AppointmentResponseDto, status: 200, description: 'Awizacja' } as const;

/**
 * Awizacje przewoźnika z kontem – wyłącznie własnej firmy (obca awizacja → 404, ochrona IDOR).
 * Rezerwacja przy ważnej umowie i OCP jest od razu potwierdzona albo – gdy plac tego wymaga –
 * czeka na zatwierdzenie dyspozytora. Jedyna droga rezerwacji (ADR 0015).
 */
@ApiTags('carrier')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('CARRIER')
@Controller('carrier/appointments')
export class CarrierAppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @ApiOperation({ summary: 'Moje awizacje (filtry, sortowanie, paginacja)' })
  @ZodResponse({ type: AppointmentListResponseDto, status: 200, description: 'Strona wyników' })
  async list(@Query() query: CarrierAppointmentListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.appointments.listForCarrier(query, user);
    return { ...result, items: result.items.map(toAppointmentResponse) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Szczegóły mojej awizacji' })
  @ZodResponse(ONE)
  @ApiNotFoundResponse({ description: 'Brak awizacji lub awizacja innej firmy' })
  async get(@Param() { id }: AppointmentIdParamDto, @CurrentUser() user: AuthUser) {
    return toAppointmentResponse(await this.appointments.getForCarrier(id, user));
  }

  @Post()
  @ApiOperation({
    summary: 'Nowa awizacja przewoźnika',
    description:
      'Firma aktywna, umowa i OCP ważne w dniu awizacji → status `CONFIRMED` (mail z QR), a gdy ' +
      'plac wymaga zatwierdzenia (`requireDispatcherApproval`) – `PENDING_VERIFICATION`. ' +
      'Bez ważnych dokumentów 409 `CARRIER_NOT_ELIGIBLE` z powodami w `details.problems`.',
  })
  @ZodResponse({ type: AppointmentResponseDto, status: 201, description: 'Nowa awizacja' })
  @ApiConflictResponse({ description: 'Termin niedostępny albo firma bez ważnej umowy/OCP' })
  async create(
    @Body() dto: CarrierAppointmentRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.createForCarrier(dto, user, meta));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Zmiana mojej awizacji',
    description:
      'VIN-y, kierowca, rejestracje, uwagi – do przyjazdu. Termin – do `cancellationCutoffHours` ' +
      'przed startem; status się nie zmienia, chyba że plac wymaga zatwierdzenia (wtedy ' +
      'potwierdzona awizacja wraca do weryfikacji).',
  })
  @ZodResponse(ONE)
  async update(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: CarrierUpdateAppointmentRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.updateByCarrier(id, dto, user, meta));
  }

  @Get(':id/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Plik .ics mojej awizacji („Dodaj do kalendarza”)' })
  @ApiProduces('text/calendar')
  @ApiOkResponse({ description: 'Wydarzenie iCalendar (RFC 5545)' })
  @ApiNotFoundResponse({ description: 'Brak awizacji lub awizacja innej firmy' })
  async ics(
    @Param() { id }: AppointmentIdParamDto,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.appointments.icsForCarrier(id, user);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return file.content;
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Anulowanie mojej awizacji (do terminu zmian)' })
  @ZodResponse(ONE)
  async cancel(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: OptionalReasonRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(
      await this.appointments.cancelByCarrier(id, user, meta, dto.reason),
    );
  }
}
