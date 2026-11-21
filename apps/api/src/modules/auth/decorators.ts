import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@yardslot/shared';
import type { Request } from 'express';
import type { AuthUser, RequestMeta } from './auth.types.js';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';
export const SKIP_CSRF_KEY = 'auth:skipCsrf';

/**
 * Endpoint dostępny bez logowania. Domyślnie WSZYSTKO wymaga uwierzytelnienia
 * (deny by default) – publiczne trasy trzeba oznaczyć jawnie.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Role dopuszczone do endpointu. ADMIN ma dostęp do wszystkiego. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Wyłącza kontrolę CSRF – tylko dla logowania (nie ma jeszcze sesji, z którą token byłby związany;
 * przed login CSRF chroni SameSite + wymóg `application/json`, którego formularz HTML nie wyśle).
 */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

export const ALLOW_PENDING_PASSWORD_KEY = 'auth:allowPendingPassword';
/**
 * Trasa dostępna także przed wymuszoną zmianą hasła (konto z hasłem tymczasowym od admina):
 * `/auth/me`, zmiana hasła, wylogowanie. Pozostałe trasy zwracają 403 PASSWORD_CHANGE_REQUIRED.
 */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

/** Zalogowany użytkownik (tylko na trasach chronionych). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<Request>().user;
  if (!user) throw new Error('CurrentUser użyty na trasie bez uwierzytelnienia');
  return user satisfies AuthUser;
});

export function requestMeta(req: Request): RequestMeta {
  return { ip: req.ip ?? null, userAgent: req.get('user-agent')?.slice(0, 300) ?? null };
}

/** Metadane żądania (IP, User-Agent) do audytu i sesji. */
export const ReqMeta = createParamDecorator((_data: unknown, ctx: ExecutionContext) =>
  requestMeta(ctx.switchToHttp().getRequest<Request>()),
);
