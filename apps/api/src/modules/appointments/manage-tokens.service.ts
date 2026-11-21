import { HttpStatus, Injectable } from '@nestjs/common';
import { ClockService } from '../../common/clock/clock.js';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import { generateToken, sha256 } from '../../common/security/tokens.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DAY = 86_400_000;
/** Link zarządzania ważny do 7 dni po zakończeniu awizacji. */
export const MANAGE_LINK_VALID_AFTER_END_MS = 7 * DAY;

export function manageLinkExpiry(endAt: Date): Date {
  return new Date(endAt.getTime() + MANAGE_LINK_VALID_AFTER_END_MS);
}

/**
 * Tokeny linku zarządzania dla gościa: 32 losowe bajty, w bazie tylko SHA-256,
 * z wygaśnięciem. Każdy mail z linkiem dostaje nowy token – wcześniejsze linki dalej działają.
 */
@Injectable()
export class ManageTokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  /** Wydaje nowy token; zwraca go jawnie tylko tutaj (do maila / odpowiedzi rezerwacji). */
  async issue(
    appointmentId: string,
    endAt: Date,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = generateToken();
    const expiresAt = manageLinkExpiry(endAt);
    await client.manageToken.create({
      data: { appointmentId, tokenHash: sha256(token), expiresAt },
    });
    return { token, expiresAt };
  }

  /**
   * Id awizacji dla tokenu z linku. Nieznany token → 404 (bez rozróżniania, czy istniał),
   * wygasły → 410, dane zanonimizowane → 410.
   */
  async resolve(token: string): Promise<string> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw notFound('Nie znaleziono awizacji dla tego linku.');
    }
    const record = await this.prisma.manageToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { appointment: { select: { anonymizedAt: true } } },
    });
    if (!record) throw notFound('Nie znaleziono awizacji dla tego linku.');
    const now = this.clock.now();
    if (record.expiresAt <= now || record.appointment.anonymizedAt) {
      throw new AppException(
        HttpStatus.GONE,
        ErrorCode.LINK_EXPIRED,
        'Link wygasł. Skontaktuj się z placem, jeśli potrzebujesz zmienić awizację.',
      );
    }
    await this.prisma.manageToken.update({ where: { id: record.id }, data: { lastUsedAt: now } });
    return record.appointmentId;
  }

  /** Po zmianie terminu ważność wszystkich linków liczy się od nowego końca. */
  async extendAll(
    appointmentId: string,
    endAt: Date,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    await client.manageToken.updateMany({
      where: { appointmentId },
      data: { expiresAt: manageLinkExpiry(endAt) },
    });
  }
}
