import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { ChangePasswordRequest, CurrentUser, LoginRequest } from '@yardslot/shared';
import { createHmac } from 'node:crypto';
import { AppException, ErrorCode } from '../../common/http/app-exception.js';
import {
  getDummyPasswordHash,
  hashPassword,
  verifyPassword,
} from '../../common/security/password.js';
import { generateToken, safeEqual, sha256 } from '../../common/security/tokens.js';
import type { Env } from '../../config/env.js';
import type { Session, User } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenPayload, AuthUser, RequestMeta } from './auth.types.js';
import type { IssuedTokens } from './cookies.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Okno, w którym ponowne użycie poprzedniego refresh tokenu uznajemy za wyścig dwóch kart. */
export const REFRESH_RACE_GRACE_MS = 15_000;

export interface AuthResult {
  user: CurrentUser;
  tokens: IssuedTokens;
}

/**
 * Uwierzytelnianie (ADR 0009): argon2id, blokada konta po N nieudanych próbach,
 * sesje z rotacją refresh tokenów i wykrywaniem ponownego użycia, krótki access token (JWT).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────────── Logowanie ─────────────────────────────

  async login(dto: LoginRequest, meta: RequestMeta): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const invalid = () =>
      new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.INVALID_CREDENTIALS,
        'Nieprawidłowy e-mail lub hasło.',
      );

    if (!user) {
      // Weryfikacja na hashu-atrapie: czas odpowiedzi nie zdradza, czy konto istnieje.
      await verifyPassword(await getDummyPasswordHash(), dto.password);
      await this.audit.log({
        action: 'auth.login.failed',
        entityType: 'User',
        ip: meta.ip,
        metadata: { reason: 'UNKNOWN_EMAIL' },
      });
      throw invalid();
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / MINUTE);
      await this.audit.log({
        action: 'auth.login.blocked',
        entityType: 'User',
        entityId: user.id,
        ip: meta.ip,
      });
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.ACCOUNT_LOCKED,
        `Konto jest tymczasowo zablokowane po zbyt wielu nieudanych próbach. Spróbuj ponownie za ${minutes} min.`,
      );
    }

    const passwordOk = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordOk) {
      await this.registerFailedLogin(user, meta);
      throw invalid();
    }
    if (!user.isActive) {
      await this.audit.log({
        action: 'auth.login.failed',
        entityType: 'User',
        entityId: user.id,
        ip: meta.ip,
        metadata: { reason: 'INACTIVE' },
      });
      throw invalid();
    }

    const refreshSecret = generateToken();
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
      });
      return tx.session.create({
        data: {
          userId: user.id,
          refreshTokenHash: sha256(refreshSecret),
          userAgent: meta.userAgent,
          ip: meta.ip,
          expiresAt: this.nextIdleExpiry(now, now),
        },
      });
    });
    await this.audit.log({
      action: 'auth.login.succeeded',
      entityType: 'User',
      entityId: user.id,
      actorUserId: user.id,
      ip: meta.ip,
      metadata: { sessionId: session.id },
    });
    return {
      user: toCurrentUser(user),
      tokens: await this.issueTokens(user, session, refreshSecret),
    };
  }

  private async registerFailedLogin(user: User, meta: RequestMeta): Promise<void> {
    const max = this.config.get('AUTH_MAX_FAILED_LOGINS', { infer: true });
    const failed = user.failedLoginCount + 1;
    const lock = failed >= max;
    await this.prisma.user.update({
      where: { id: user.id },
      data: lock
        ? {
            failedLoginCount: 0,
            lockedUntil: new Date(
              Date.now() + this.config.get('AUTH_LOCKOUT_MINUTES', { infer: true }) * MINUTE,
            ),
          }
        : { failedLoginCount: failed },
    });
    await this.audit.log({
      action: lock ? 'auth.account.locked' : 'auth.login.failed',
      entityType: 'User',
      entityId: user.id,
      ip: meta.ip,
      metadata: { reason: 'BAD_PASSWORD', failedAttempts: failed },
    });
  }

  // ───────────────────────────── Odświeżanie i wylogowanie ─────────────────────────────

  async refresh(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<AuthResult> {
    const expired = () =>
      new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.SESSION_EXPIRED,
        'Sesja wygasła. Zaloguj się ponownie.',
      );
    const parsed = parseRefreshToken(rawRefreshToken);
    if (!parsed) throw expired();

    const session = await this.prisma.session.findUnique({
      where: { id: parsed.sessionId },
      include: { user: true },
    });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || !session.user.isActive) {
      throw expired();
    }

    const presented = sha256(parsed.secret);
    if (!safeEqual(presented, session.refreshTokenHash)) {
      const isRecentPrevious =
        session.previousTokenHash !== null &&
        safeEqual(presented, session.previousTokenHash) &&
        session.rotatedAt !== null &&
        now.getTime() - session.rotatedAt.getTime() <= REFRESH_RACE_GRACE_MS;
      if (isRecentPrevious) {
        // Druga karta odświeżyła równolegle – przeglądarka ma już nowe ciasteczka, wystarczy ponowić.
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.REFRESH_RACE,
          'Sesja została właśnie odświeżona. Ponów żądanie.',
        );
      }
      // Ponowne użycie starego tokenu = możliwa kradzież → unieważniamy całą sesję.
      await this.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: now, revokedReason: 'REFRESH_TOKEN_REUSE' },
      });
      this.logger.warn(`Wykryto ponowne użycie refresh tokenu (sesja ${session.id})`);
      await this.audit.log({
        action: 'auth.refresh.reuse_detected',
        entityType: 'Session',
        entityId: session.id,
        actorUserId: session.userId,
        ip: meta.ip,
      });
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.REFRESH_TOKEN_REUSED,
        'Sesja została unieważniona ze względów bezpieczeństwa. Zaloguj się ponownie.',
      );
    }

    const refreshSecret = generateToken();
    // Warunek na bieżący hash: dwa równoległe odświeżenia nie mogą oba wygrać rotacji.
    const rotated = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: session.refreshTokenHash, revokedAt: null },
      data: {
        previousTokenHash: session.refreshTokenHash,
        refreshTokenHash: sha256(refreshSecret),
        rotatedAt: now,
        lastUsedAt: now,
        expiresAt: this.nextIdleExpiry(now, session.createdAt),
        ip: meta.ip,
      },
    });
    if (rotated.count === 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.REFRESH_RACE,
        'Sesja została właśnie odświeżona. Ponów żądanie.',
      );
    }
    const updated = await this.prisma.session.findUniqueOrThrow({ where: { id: session.id } });
    return {
      user: toCurrentUser(session.user),
      tokens: await this.issueTokens(session.user, updated, refreshSecret),
    };
  }

  async logout(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<void> {
    const parsed = parseRefreshToken(rawRefreshToken);
    if (!parsed) return;
    const session = await this.prisma.session.findUnique({ where: { id: parsed.sessionId } });
    if (!session || session.revokedAt) return;
    // Wylogować może tylko posiadacz bieżącego tokenu tej sesji.
    if (!safeEqual(sha256(parsed.secret), session.refreshTokenHash)) return;
    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
    await this.audit.log({
      action: 'auth.logout',
      entityType: 'Session',
      entityId: session.id,
      actorUserId: session.userId,
      ip: meta.ip,
    });
  }

  // ───────────────────────────── Weryfikacja żądań ─────────────────────────────

  /**
   * Weryfikuje access token i stan sesji w bazie. Sprawdzenie bazy (1 zapytanie po kluczu)
   * sprawia, że wylogowanie, unieważnienie sesji i dezaktywacja konta działają natychmiast,
   * a nie dopiero po wygaśnięciu JWT.
   */
  async authenticateAccessToken(token: string): Promise<AuthUser | null> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      return null;
    }
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user.isActive
    ) {
      return null;
    }
    return { ...toCurrentUser(session.user), sessionId: session.id };
  }

  /** Token CSRF powiązany z sesją: HMAC(sekret, sessionId). Nie da się go podrobić bez sekretu. */
  csrfTokenFor(sessionId: string): string {
    return createHmac('sha256', this.config.get('JWT_ACCESS_SECRET', { infer: true }))
      .update(`csrf:${sessionId}`)
      .digest('base64url');
  }

  /** Identyfikator sesji z refresh tokenu (bez weryfikacji) – do kontroli CSRF na /auth/*. */
  sessionIdFromRefreshToken(raw: string | undefined): string | null {
    return parseRefreshToken(raw)?.sessionId ?? null;
  }

  // ───────────────────────────── Zmiana hasła ─────────────────────────────

  async changePassword(
    user: AuthUser,
    dto: ChangePasswordRequest,
    meta: RequestMeta,
  ): Promise<void> {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await verifyPassword(record.passwordHash, dto.currentPassword))) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.VALIDATION_FAILED,
        'Przesłane dane są niepoprawne.',
        [{ path: 'currentPassword', code: 'invalid', message: 'Obecne hasło jest nieprawidłowe.' }],
      );
    }
    const localPart = record.email.split('@')[0]!.toLowerCase();
    if (localPart.length >= 4 && dto.newPassword.toLowerCase().includes(localPart)) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.VALIDATION_FAILED,
        'Przesłane dane są niepoprawne.',
        [
          {
            path: 'newPassword',
            code: 'custom',
            message: 'Hasło nie może zawierać adresu e-mail.',
          },
        ],
      );
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(dto.newPassword),
          passwordChangedAt: now,
          mustChangePassword: false,
        },
      }),
      // Pozostałe sesje (inne urządzenia) zostają unieważnione.
      this.prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null, id: { not: user.sessionId } },
        data: { revokedAt: now, revokedReason: 'PASSWORD_CHANGED' },
      }),
    ]);
    await this.audit.log({
      action: 'auth.password.changed',
      entityType: 'User',
      entityId: user.id,
      actorUserId: user.id,
      ip: meta.ip,
    });
  }

  // ───────────────────────────── Pomocnicze ─────────────────────────────

  private async issueTokens(
    user: User,
    session: Session,
    refreshSecret: string,
  ): Promise<IssuedTokens> {
    const ttlMinutes = this.config.get('ACCESS_TOKEN_TTL_MINUTES', { infer: true });
    const payload: AccessTokenPayload = { sub: user.id, sid: session.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: ttlMinutes * 60 });
    return {
      accessToken,
      accessTokenExpiresAt: new Date(Date.now() + ttlMinutes * MINUTE),
      refreshToken: `${session.id}.${refreshSecret}`,
      refreshTokenExpiresAt: session.expiresAt,
      csrfToken: this.csrfTokenFor(session.id),
    };
  }

  /** Wygaśnięcie po bezczynności, ale nie później niż bezwzględny limit życia sesji. */
  private nextIdleExpiry(now: Date, sessionCreatedAt: Date): Date {
    const idle = now.getTime() + this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * DAY;
    const absolute =
      sessionCreatedAt.getTime() + this.config.get('SESSION_MAX_AGE_DAYS', { infer: true }) * DAY;
    return new Date(Math.min(idle, absolute));
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseRefreshToken(raw: string | undefined): { sessionId: string; secret: string } | null {
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const sessionId = raw.slice(0, dot);
  const secret = raw.slice(dot + 1);
  if (!UUID_PATTERN.test(sessionId) || secret.length < 32) return null;
  return { sessionId, secret };
}

export function toCurrentUser(user: User): CurrentUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    carrierCompanyId: user.carrierCompanyId,
    mustChangePassword: user.mustChangePassword,
  };
}
