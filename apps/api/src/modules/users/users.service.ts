import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminUserListQuery,
  type AdminUserResponse,
  type CreateUserRequest,
  type UpdateUserRequest,
  UserRole,
} from '@yardslot/shared';
import { randomInt } from 'node:crypto';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import { hashPassword } from '../../common/security/password.js';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

const WITH_COMPANY = { carrierCompany: { select: { id: true, name: true } } } as const;
type UserWithCompany = User & { carrierCompany: { id: string; name: string } | null };

/** Alfabet hasła tymczasowego bez znaków mylących się przy przepisywaniu (0/O, 1/l/I). */
const TEMP_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Hasło tymczasowe: 4 grupy po 4 znaki (np. `Kp7m-Zr3x-…`) – 19 znaków, ok. 93 bity entropii. */
export function generateTemporaryPassword(): string {
  const group = () =>
    Array.from({ length: 4 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join('');
  return [group(), group(), group(), group()].join('-');
}

export function toAdminUserResponse(user: UserWithCompany, now = new Date()): AdminUserResponse {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    carrierCompany: user.carrierCompany,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    lockedUntil: user.lockedUntil && user.lockedUntil > now ? user.lockedUntil.toISOString() : null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

const unprocessable = (path: string, message: string) =>
  new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.VALIDATION_FAILED,
    'Przesłane dane są niepoprawne.',
    [{ path, code: 'custom', message }],
  );

const conflict = (message: string) =>
  new AppException(HttpStatus.CONFLICT, ErrorCode.BUSINESS_RULE_VIOLATION, message);

/**
 * Zarządzanie kontami (admin): personel i przewoźnicy. Hasło nadaje serwer (tymczasowe, zmiana
 * przy pierwszym logowaniu). Zmiana roli, dezaktywacja i reset hasła unieważniają sesje konta.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AdminUserListQuery) {
    const where: Prisma.UserWhereInput = {
      ...(query.role && { role: query.role }),
      ...(query.isActive !== undefined && { isActive: query.isActive }),
      ...(query.q && {
        OR: (['email', 'firstName', 'lastName'] as const).map((field) => ({
          [field]: { contains: query.q, mode: Prisma.QueryMode.insensitive },
        })),
      }),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: WITH_COMPANY,
        orderBy: [{ role: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      items: items.map((u) => toAdminUserResponse(u)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(id: string): Promise<UserWithCompany> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: WITH_COMPANY });
    if (!user) throw notFound('Nie znaleziono użytkownika.');
    return user;
  }

  async create(dto: CreateUserRequest, actor: AuthUser, meta: RequestMeta) {
    await this.assertCompany(dto.role, dto.carrierCompanyId ?? null);
    const temporaryPassword = generateTemporaryPassword();
    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          firstName: dto.firstName,
          lastName: dto.lastName,
          role: dto.role,
          carrierCompanyId: dto.role === UserRole.CARRIER ? (dto.carrierCompanyId ?? null) : null,
          passwordHash: await hashPassword(temporaryPassword),
          mustChangePassword: true,
        },
        include: WITH_COMPANY,
      });
      await this.audit.log({
        action: 'admin.user.created',
        entityType: 'User',
        entityId: user.id,
        actorUserId: actor.id,
        ip: meta.ip,
        metadata: { role: user.role },
      });
      return { user: toAdminUserResponse(user), temporaryPassword };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.CONFLICT,
          'Konto z tym adresem e-mail już istnieje.',
          [{ path: 'email', code: 'custom', message: 'Ten adres e-mail jest już zajęty.' }],
        );
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserRequest, actor: AuthUser, meta: RequestMeta) {
    const current = await this.get(id);
    const role = dto.role ?? current.role;
    const isActive = dto.isActive ?? current.isActive;
    if (id === actor.id && (role !== current.role || !isActive)) {
      throw conflict('Nie możesz zmienić własnej roli ani wyłączyć własnego konta.');
    }
    let companyId: string | null = null;
    if (role === UserRole.CARRIER) {
      companyId =
        dto.carrierCompanyId !== undefined ? dto.carrierCompanyId : current.carrierCompanyId;
    }
    await this.assertCompany(role, companyId);

    const losesAdmin =
      current.role === UserRole.ADMIN && current.isActive && (role !== UserRole.ADMIN || !isActive);
    const revokeSessions = role !== current.role || (!isActive && current.isActive);

    const user = await this.prisma.$transaction(async (tx) => {
      if (losesAdmin) {
        const otherAdmins = await tx.user.count({
          where: { role: UserRole.ADMIN, isActive: true, id: { not: id } },
        });
        if (otherAdmins === 0) {
          throw conflict('To ostatni aktywny administrator – najpierw nadaj tę rolę komuś innemu.');
        }
      }
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(dto.firstName !== undefined && { firstName: dto.firstName }),
          ...(dto.lastName !== undefined && { lastName: dto.lastName }),
          role,
          isActive,
          carrierCompanyId: companyId,
        },
        include: WITH_COMPANY,
      });
      if (revokeSessions) await this.revokeSessions(tx, id, 'ADMIN_CHANGE');
      return updated;
    });
    await this.audit.log({
      action: 'admin.user.updated',
      entityType: 'User',
      entityId: id,
      actorUserId: actor.id,
      ip: meta.ip,
      metadata: {
        fields: Object.keys(dto).filter((k) => dto[k as keyof UpdateUserRequest] !== undefined),
        ...(role !== current.role && { role: { from: current.role, to: role } }),
        ...(isActive !== current.isActive && { isActive }),
      },
    });
    return toAdminUserResponse(user);
  }

  /** Nowe hasło tymczasowe + unieważnienie sesji (np. zgubione hasło). */
  async resetPassword(id: string, actor: AuthUser, meta: RequestMeta) {
    await this.get(id);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
        include: WITH_COMPANY,
      });
      await this.revokeSessions(tx, id, 'PASSWORD_RESET');
      return updated;
    });
    await this.audit.log({
      action: 'admin.user.password_reset',
      entityType: 'User',
      entityId: id,
      actorUserId: actor.id,
      ip: meta.ip,
    });
    return { user: toAdminUserResponse(user), temporaryPassword };
  }

  /** Zdjęcie blokady po nieudanych logowaniach. */
  async unlock(id: string, actor: AuthUser, meta: RequestMeta) {
    await this.get(id);
    const user = await this.prisma.user.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil: null },
      include: WITH_COMPANY,
    });
    await this.audit.log({
      action: 'admin.user.unlocked',
      entityType: 'User',
      entityId: id,
      actorUserId: actor.id,
      ip: meta.ip,
    });
    return toAdminUserResponse(user);
  }

  private async assertCompany(role: UserRole, companyId: string | null): Promise<void> {
    if (role !== UserRole.CARRIER) return;
    if (!companyId) {
      throw unprocessable(
        'carrierCompanyId',
        'Wybierz firmę przewozową, do której należy konto przewoźnika.',
      );
    }
    const exists = await this.prisma.carrierCompany.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!exists) throw unprocessable('carrierCompanyId', 'Nie ma takiej firmy przewozowej.');
  }

  private async revokeSessions(tx: Prisma.TransactionClient, userId: string, reason: string) {
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}
