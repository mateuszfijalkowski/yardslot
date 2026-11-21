import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  adminUserListQuerySchema,
  adminUserListResponseSchema,
  adminUserResponseSchema,
  createUserRequestSchema,
  temporaryPasswordResponseSchema,
  updateUserRequestSchema,
  uuidSchema,
} from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { CurrentUser, ReqMeta, Roles } from '../auth/decorators.js';
import { toAdminUserResponse, UsersService } from './users.service.js';

class AdminUserListQueryDto extends createZodDto(adminUserListQuerySchema) {}
class AdminUserListResponseDto extends createZodDto(adminUserListResponseSchema) {}
class AdminUserResponseDto extends createZodDto(adminUserResponseSchema) {}
class CreateUserRequestDto extends createZodDto(createUserRequestSchema) {}
class UpdateUserRequestDto extends createZodDto(updateUserRequestSchema) {}
class TemporaryPasswordResponseDto extends createZodDto(temporaryPasswordResponseSchema) {}
class UserIdParamDto extends createZodDto(z.object({ id: uuidSchema })) {}

const USER = { type: AdminUserResponseDto, status: 200, description: 'Konto' } as const;

@ApiTags('admin')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('ADMIN')
@Controller('admin/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Lista kont (filtr roli, aktywności, wyszukiwarka)' })
  @ZodResponse({ type: AdminUserListResponseDto, status: 200, description: 'Strona wyników' })
  list(@Query() query: AdminUserListQueryDto) {
    return this.users.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Szczegóły konta' })
  @ZodResponse(USER)
  async get(@Param() { id }: UserIdParamDto) {
    return toAdminUserResponse(await this.users.get(id));
  }

  @Post()
  @ApiOperation({
    summary: 'Nowe konto',
    description:
      'Serwer generuje hasło tymczasowe (zwracane tylko w tej odpowiedzi). Po pierwszym logowaniu ' +
      'konto musi zmienić hasło. Przewoźnik wymaga `carrierCompanyId`.',
  })
  @ZodResponse({ type: TemporaryPasswordResponseDto, status: 201, description: 'Utworzono' })
  @ApiConflictResponse({ description: 'E-mail zajęty' })
  create(
    @Body() dto: CreateUserRequestDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.create(dto, actor, meta);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edycja konta (dane, rola, firma, aktywność)',
    description:
      'Zmiana roli lub dezaktywacja unieważnia sesje konta. Nie można zmienić własnej roli, ' +
      'wyłączyć własnego konta ani odebrać roli ostatniemu aktywnemu administratorowi.',
  })
  @ZodResponse(USER)
  @ApiConflictResponse({ description: 'Reguła biznesowa (własne konto, ostatni admin)' })
  update(
    @Param() { id }: UserIdParamDto,
    @Body() dto: UpdateUserRequestDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.update(id, dto, actor, meta);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Nowe hasło tymczasowe (unieważnia sesje, zdejmuje blokadę)' })
  @ZodResponse({ type: TemporaryPasswordResponseDto, status: 200, description: 'Nowe hasło' })
  resetPassword(
    @Param() { id }: UserIdParamDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.resetPassword(id, actor, meta);
  }

  @Post(':id/unlock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Zdjęcie blokady po nieudanych logowaniach' })
  @ZodResponse(USER)
  unlock(
    @Param() { id }: UserIdParamDto,
    @CurrentUser() actor: AuthUser,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.unlock(id, actor, meta);
  }
}
