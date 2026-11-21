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
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { CurrentUser, ReqMeta, Roles } from '../auth/decorators.js';
import { toAppointmentResponse, toEventResponse, toNoteResponse } from './appointment.mapper.js';
import {
  AppointmentCalendarQueryDto,
  AppointmentCalendarResponseDto,
  AppointmentEventListResponseDto,
  AppointmentIdParamDto,
  AppointmentListQueryDto,
  AppointmentListResponseDto,
  AppointmentNoteListResponseDto,
  AppointmentNoteResponseDto,
  AppointmentResponseDto,
  CreateNoteRequestDto,
  GateCheckInRequestDto,
  OptionalReasonRequestDto,
  ReasonRequestDto,
  RemoveVehicleRequestDto,
  UpdateAppointmentRequestDto,
} from './appointments.dto.js';
import { AppointmentsService } from './appointments.service.js';

const STATUS_CHANGED = {
  type: AppointmentResponseDto,
  status: 200,
  description: 'Awizacja po zmianie',
} as const;

/**
 * Awizacje dla personelu. Dyspozytor: przegląd, edycja, weryfikacja, anulowanie.
 * Brama: odczyt dnia, wjazd, wyjazd, no-show. ADMIN: wszystko.
 */
@ApiTags('appointments')
@ApiCookieAuth()
@ApiSecurity('csrf')
@ApiUnauthorizedResponse({ description: 'Wymagane zalogowanie' })
@ApiForbiddenResponse({ description: 'Brak uprawnień / brak tokenu CSRF' })
@Roles('DISPATCHER', 'GATE')
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista awizacji – filtry, wyszukiwarka, sortowanie, paginacja',
    description:
      '`status` można podać wielokrotnie albo po przecinku. `q` szuka w nr ref., kodzie, rejestracjach, ' +
      'VIN (pełny), nr dokumentu, nazwie firmy i kontakcie. `from`/`to` – dni startu w strefie placu.',
  })
  @ZodResponse({ type: AppointmentListResponseDto, status: 200, description: 'Strona wyników' })
  async list(@Query() query: AppointmentListQueryDto) {
    const result = await this.appointments.list(query);
    return { ...result, items: result.items.map(toAppointmentResponse) };
  }

  // Przed `:id` – inaczej „calendar” trafiłby do walidacji identyfikatora.
  @Get('calendar')
  @ApiOperation({
    summary: 'Awizacje do kalendarza (zakres dni, bez paginacji)',
    description:
      'Lekkie dane do widoków dzień/tydzień/miesiąc/lista. Domyślnie bez odrzuconych i anulowanych ' +
      '(`includeInactive=true` – wszystkie). Maks. 62 dni.',
  })
  @ZodResponse({
    type: AppointmentCalendarResponseDto,
    status: 200,
    description: 'Awizacje w zakresie',
  })
  calendar(@Query() query: AppointmentCalendarQueryDto) {
    return this.appointments.calendar(query);
  }

  @Get('export.csv')
  @Roles('DISPATCHER')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Eksport CSV (filtry jak w liście)',
    description:
      'Separator `;`, BOM UTF-8 (Excel PL), maks. 10 000 wierszy. Komórki zaczynające się od ' +
      "`= + - @` dostają prefiks `'` (ochrona przed wstrzykiwaniem formuł). Eksport trafia do audytu.",
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'Plik CSV' })
  async exportCsv(
    @Query() query: AppointmentListQueryDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="awizacje-${stamp}.csv"`);
    return this.appointments.exportCsv(query, user, meta);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Szczegóły awizacji' })
  @ZodResponse({ type: AppointmentResponseDto, status: 200, description: 'Awizacja' })
  @ApiNotFoundResponse({ description: 'Nie ma takiej awizacji' })
  async get(@Param() { id }: AppointmentIdParamDto) {
    return toAppointmentResponse(await this.appointments.get(id));
  }

  @Patch(':id')
  @Roles('DISPATCHER')
  @ApiOperation({
    summary: 'Edycja / przełożenie awizacji',
    description:
      'Zmiana terminu lub liczby aut sprawdza dostępność w transakcji z blokadą (bez minimalnego ' +
      'wyprzedzenia dla personelu). Tylko statusy PENDING_VERIFICATION i CONFIRMED.',
  })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Termin niedostępny lub status nie pozwala na edycję' })
  async update(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: UpdateAppointmentRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.update(id, dto, user, meta));
  }

  @Post(':id/approve')
  @Roles('DISPATCHER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Zatwierdzenie zgłoszenia (PENDING_VERIFICATION → CONFIRMED)' })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Niedozwolone przejście statusu' })
  async approve(
    @Param() { id }: AppointmentIdParamDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.transition(id, 'APPROVE', user, meta));
  }

  @Post(':id/reject')
  @Roles('DISPATCHER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Odrzucenie zgłoszenia – powód obowiązkowy' })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Niedozwolone przejście statusu' })
  async reject(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: ReasonRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(
      await this.appointments.transition(id, 'REJECT', user, meta, dto.reason),
    );
  }

  @Post(':id/cancel')
  @Roles('DISPATCHER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Anulowanie przez personel – powód obowiązkowy' })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Niedozwolone przejście statusu' })
  async cancel(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: ReasonRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(
      await this.appointments.transition(id, 'CANCEL', user, meta, dto.reason),
    );
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Wjazd na plac (tylko w dniu awizacji; po tolerancji – flaga spóźnienia)',
  })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Niedozwolone przejście lub inny dzień' })
  async checkIn(
    @Param() { id }: AppointmentIdParamDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.transition(id, 'CHECK_IN', user, meta));
  }

  @Post(':id/check-out')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Wyjazd z placu (CHECKED_IN → COMPLETED)' })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Niedozwolone przejście statusu' })
  async checkOut(
    @Param() { id }: AppointmentIdParamDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.transition(id, 'CHECK_OUT', user, meta));
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Oznaczenie „nie przyjechał” (po upływie tolerancji spóźnienia)' })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Za wcześnie lub niedozwolone przejście' })
  async noShow(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: OptionalReasonRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(
      await this.appointments.transition(id, 'MARK_NO_SHOW', user, meta, dto.reason),
    );
  }

  @Post(':id/remove-vehicle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Usunięcie auta, którego laweta nie zabrała',
    description:
      'Awizacja potwierdzona lub na placu, więcej niż 1 auto. `vin` – gdy wszystkie auta mają VIN. ' +
      'Liczba aut i czas obsługi maleją; w historii zdarzenie `VEHICLE_REMOVED` z VIN-em i powodem.',
  })
  @ZodResponse(STATUS_CHANGED)
  @ApiConflictResponse({ description: 'Zły status albo ostatnie auto w awizacji' })
  async removeVehicle(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: RemoveVehicleRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.removeVehicle(id, dto, user, meta));
  }

  @Get(':id/notes')
  @ApiOperation({ summary: 'Notatki wewnętrzne personelu' })
  @ZodResponse({ type: AppointmentNoteListResponseDto, status: 200, description: 'Notatki' })
  async notes(@Param() { id }: AppointmentIdParamDto) {
    return (await this.appointments.listNotes(id)).map(toNoteResponse);
  }

  @Post(':id/notes')
  @ApiOperation({ summary: 'Nowa notatka wewnętrzna' })
  @ZodResponse({ type: AppointmentNoteResponseDto, status: 201, description: 'Dodana notatka' })
  async addNote(
    @Param() { id }: AppointmentIdParamDto,
    @Body() dto: CreateNoteRequestDto,
    @CurrentUser() user: AuthUser,
  ) {
    return toNoteResponse(await this.appointments.addNote(id, dto, user));
  }

  @Get(':id/history')
  @ApiOperation({
    summary: 'Historia zmian statusu i edycji (kto, kiedy, z jakiego na jaki, powód)',
  })
  @ZodResponse({ type: AppointmentEventListResponseDto, status: 200, description: 'Zdarzenia' })
  async history(@Param() { id }: AppointmentIdParamDto) {
    return (await this.appointments.history(id)).map(toEventResponse);
  }
}

@ApiTags('gate')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('GATE', 'DISPATCHER')
@Controller('gate')
export class GateController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Post('check-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Wjazd po kodzie (skan QR lub wpisanie ręczne)' })
  @ZodResponse(STATUS_CHANGED)
  @ApiNotFoundResponse({ description: 'Nieznany kod' })
  @ApiConflictResponse({ description: 'Status lub dzień nie pozwala na wjazd' })
  async checkIn(
    @Body() dto: GateCheckInRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return toAppointmentResponse(await this.appointments.checkInByCode(dto.code, user, meta));
  }
}
