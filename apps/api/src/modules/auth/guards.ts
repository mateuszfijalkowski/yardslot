import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@yardslot/shared';
import type { Request } from 'express';
import { AppException, ErrorCode, forbidden } from '../../common/http/app-exception.js';
import { safeEqual } from '../../common/security/tokens.js';
import { AuthService } from './auth.service.js';
import { ACCESS_COOKIE, CSRF_HEADER, REFRESH_COOKIE } from './cookies.js';
import {
  ALLOW_PENDING_PASSWORD_KEY,
  IS_PUBLIC_KEY,
  ROLES_KEY,
  SKIP_CSRF_KEY,
} from './decorators.js';

function isPublic(reflector: Reflector, ctx: ExecutionContext): boolean {
  return (
    reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]) ?? false
  );
}

function cookie(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  return cookies?.[name];
}

/**
 * Uwierzytelnianie (globalny guard). Deny by default: trasa bez `@Public()` wymaga ważnego
 * access tokenu w ciasteczku `ys_at` i aktywnej sesji.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (isPublic(this.reflector, ctx)) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = cookie(req, ACCESS_COOKIE);
    if (!token) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.UNAUTHENTICATED,
        'Wymagane zalogowanie.',
      );
    }
    const user = await this.auth.authenticateAccessToken(token);
    if (!user) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.SESSION_EXPIRED,
        'Sesja wygasła. Odśwież sesję lub zaloguj się ponownie.',
      );
    }
    req.user = user;
    return true;
  }
}

/**
 * RBAC: `@Roles(...)` na kontrolerze lub metodzie. ADMIN przechodzi każdą kontrolę ról.
 * Konto z hasłem tymczasowym (od admina) ma dostęp tylko do tras z `@AllowPendingPasswordChange()`.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (isPublic(this.reflector, ctx)) return true;
    const pendingUser = ctx.switchToHttp().getRequest<Request>().user;
    if (
      pendingUser?.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_KEY, [
        ctx.getHandler(),
        ctx.getClass(),
      ])
    ) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.PASSWORD_CHANGE_REQUIRED,
        'Najpierw zmień hasło tymczasowe nadane przez administratora.',
      );
    }
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (user && (user.role === UserRole.ADMIN || roles.includes(user.role))) return true;
    throw forbidden();
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF dla żądań zmieniających stan, gdy żądanie niesie sesję w ciasteczku.
 * Nagłówek `X-CSRF-Token` musi równać się HMAC(sekret, sessionId) – token powiązany z sesją
 * (wariant „signed double submit” wg OWASP). Sesję bierzemy z access tokenu albo – na trasach
 * `/auth/refresh` i `/auth/logout` – z refresh tokenu. Do tego `SameSite=Lax` (obrona warstwowa).
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (skip) return true;
    const sessionId =
      req.user?.sessionId ?? this.auth.sessionIdFromRefreshToken(cookie(req, REFRESH_COOKIE));
    if (!sessionId) return true; // brak sesji w ciasteczkach = brak czego chronić (np. logowanie, formularz gościa)
    const header = req.get(CSRF_HEADER);
    if (header && safeEqual(header, this.auth.csrfTokenFor(sessionId))) return true;
    throw new AppException(
      HttpStatus.FORBIDDEN,
      ErrorCode.CSRF_TOKEN_INVALID,
      'Brak lub niepoprawny token CSRF. Odśwież stronę i spróbuj ponownie.',
    );
  }
}
