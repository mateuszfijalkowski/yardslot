import type { UserRole } from '@yardslot/shared';

/** Zalogowany użytkownik dołączany do żądania przez `JwtAuthGuard` (`req.user`). */
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  carrierCompanyId: string | null;
  /** Hasło nadane przez admina – do zmiany dostęp tylko do tras z `@AllowPendingPasswordChange()`. */
  mustChangePassword: boolean;
  sessionId: string;
}

/** Ładunek access tokenu (JWT HS256). Bez danych osobowych – tylko identyfikatory i rola. */
export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: UserRole;
}

/** Kontekst żądania do audytu i sesji. */
export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

declare global {
  // Rozszerzenie typu żądania Express (wymagana składnia przestrzeni nazw).
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
