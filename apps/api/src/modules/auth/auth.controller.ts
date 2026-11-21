import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import type { Env } from '../../config/env.js';
import {
  AuthSessionResponseDto,
  ChangePasswordRequestDto,
  CurrentUserDto,
  LoginRequestDto,
} from './auth.dto.js';
import { type AuthResult, AuthService } from './auth.service.js';
import type { AuthUser, RequestMeta } from './auth.types.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies.js';
import {
  AllowPendingPasswordChange,
  CurrentUser,
  Public,
  ReqMeta,
  SkipCsrf,
} from './decorators.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get secureCookies(): boolean {
    return (
      this.config.get('COOKIE_SECURE', { infer: true }) ??
      this.config.get('NODE_ENV', { infer: true }) === 'production'
    );
  }

  private respond(res: Response, result: AuthResult) {
    setAuthCookies(res, result.tokens, this.secureCookies);
    return {
      user: result.user,
      accessTokenExpiresAt: result.tokens.accessTokenExpiresAt.toISOString(),
    };
  }

  @Post('login')
  @Public()
  @SkipCsrf()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Logowanie',
    description:
      'Ustawia ciasteczka httpOnly `ys_at` (access) i `ys_rt` (refresh) oraz `ys_csrf` (token do nagłówka `X-CSRF-Token`). ' +
      'Po N nieudanych próbach konto jest czasowo blokowane. Limit: 10 prób/min z jednego IP.',
  })
  @ZodResponse({ type: AuthSessionResponseDto, status: 200, description: 'Zalogowano' })
  @ApiUnauthorizedResponse({
    description:
      'Złe dane logowania (`INVALID_CREDENTIALS`) lub konto zablokowane (`ACCOUNT_LOCKED`)',
  })
  @ApiTooManyRequestsResponse({ description: 'Za dużo prób logowania' })
  async login(
    @Body() dto: LoginRequestDto,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.login(dto, meta));
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiSecurity('csrf')
  @ApiOperation({
    summary: 'Odświeżenie sesji (rotacja refresh tokenu)',
    description:
      'Wymaga ciasteczka `ys_rt` i nagłówka `X-CSRF-Token`. Ponowne użycie starego refresh tokenu unieważnia sesję.',
  })
  @ZodResponse({
    type: AuthSessionResponseDto,
    status: 200,
    description: 'Nowe tokeny w ciasteczkach',
  })
  @ApiUnauthorizedResponse({ description: 'Sesja wygasła lub unieważniona' })
  @ApiConflictResponse({ description: 'Równoległe odświeżenie z innej karty – ponów żądanie' })
  async refresh(
    @Req() req: Request,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      return this.respond(res, await this.auth.refresh(readRefreshCookie(req), meta));
    } catch (error) {
      const code = (error as { getResponse?: () => { code?: string } }).getResponse?.().code;
      if (code !== 'REFRESH_RACE') clearAuthCookies(res, this.secureCookies);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiSecurity('csrf')
  @ApiOperation({ summary: 'Wylogowanie (unieważnia sesję i czyści ciasteczka)' })
  @ApiNoContentResponse({ description: 'Wylogowano' })
  async logout(
    @Req() req: Request,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(readRefreshCookie(req), meta);
    clearAuthCookies(res, this.secureCookies);
  }

  @Get('me')
  @AllowPendingPasswordChange()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Zalogowany użytkownik' })
  @ZodResponse({ type: CurrentUserDto, status: 200, description: 'Dane zalogowanego użytkownika' })
  @ApiUnauthorizedResponse({ description: 'Brak lub wygasła sesja' })
  me(@CurrentUser() user: AuthUser) {
    const { sessionId: _sessionId, ...current } = user;
    return current;
  }

  @Post('change-password')
  @AllowPendingPasswordChange()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth()
  @ApiSecurity('csrf')
  @ApiOperation({
    summary: 'Zmiana hasła',
    description: 'Min. 12 znaków. Po zmianie pozostałe sesje użytkownika są unieważniane.',
  })
  @ApiNoContentResponse({ description: 'Hasło zmienione' })
  @ApiForbiddenResponse({ description: 'Brak tokenu CSRF' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordRequestDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.changePassword(user, dto, meta);
  }
}

function readRefreshCookie(req: Request): string | undefined {
  return (req.cookies as Record<string, string | undefined> | undefined)?.[REFRESH_COOKIE];
}
