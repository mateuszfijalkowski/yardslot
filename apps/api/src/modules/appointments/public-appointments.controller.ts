import { Body, Controller, HttpStatus, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ZodResponse } from 'nestjs-zod';
import { AppException, ErrorCode } from '../../common/http/app-exception.js';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.types.js';
import { Public, ReqMeta } from '../auth/decorators.js';
import {
  CreateAppointmentResponseDto,
  CreateGuestAppointmentRequestDto,
} from './appointments.dto.js';
import { AppointmentsService } from './appointments.service.js';

@ApiTags('public')
@Public()
@Controller('public/appointments')
export class PublicAppointmentsController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Rezerwacja gościa (bez konta)',
    description:
      'Awizacja trafia do weryfikacji (`PENDING_VERIFICATION`). Dostępność sprawdzana ostatecznie ' +
      'w transakcji z blokadą dnia – przy konflikcie 409 `SLOT_UNAVAILABLE` z propozycjami ' +
      'najbliższych wolnych terminów w `details.suggestions`. `manageToken` (link zarządzania) ' +
      'zwracany jest tylko w tej odpowiedzi. Limit: 10 żądań/min z IP; pole `website` to honeypot.',
  })
  @ZodResponse({
    type: CreateAppointmentResponseDto,
    status: 201,
    description: 'Przyjęto zgłoszenie',
  })
  @ApiConflictResponse({ description: 'Termin niedostępny (`SLOT_UNAVAILABLE`) + propozycje' })
  @ApiUnprocessableEntityResponse({ description: 'Błędy walidacji pól' })
  @ApiTooManyRequestsResponse({ description: 'Za dużo zgłoszeń z jednego adresu' })
  async create(@Body() dto: CreateGuestAppointmentRequestDto, @ReqMeta() meta: RequestMeta) {
    if (dto.website) {
      // Honeypot wypełniony – prawie na pewno bot. Ogólny komunikat, bez podpowiedzi.
      await this.audit.log({
        action: 'public.honeypot_triggered',
        entityType: 'Appointment',
        ip: meta.ip,
      });
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.VALIDATION_FAILED,
        'Nie udało się przyjąć zgłoszenia.',
      );
    }
    const { appointment, manageToken, manageTokenExpiresAt } = await this.appointments.createGuest(
      dto,
      meta,
    );
    return {
      id: appointment.id,
      referenceNumber: appointment.referenceNumber,
      status: appointment.status,
      type: appointment.type,
      startAt: appointment.startAt.toISOString(),
      endAt: appointment.endAt.toISOString(),
      vehicleCount: appointment.vehicleCount,
      checkInCode: appointment.checkInCode,
      manageToken,
      manageTokenExpiresAt: manageTokenExpiresAt.toISOString(),
    };
  }
}
