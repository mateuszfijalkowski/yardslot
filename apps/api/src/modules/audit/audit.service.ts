import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  actorUserId?: string | null;
  ip?: string | null;
  /** Bez danych osobowych (RODO) – identyfikatory, nazwy pól, wartości reguł. */
  metadata?: Prisma.InputJsonValue;
}

/**
 * Log audytowy: logowania, akcje personelu i admina, zmiany konfiguracji.
 * Można zapisać w bieżącej transakcji (`tx`), żeby wpis powstał tylko razem ze zmianą.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          actorUserId: entry.actorUserId ?? null,
          ip: entry.ip ?? null,
          metadata: entry.metadata ?? {},
        },
      });
    } catch (error) {
      // W transakcji błąd musi przerwać operację; poza nią audyt nie może wywrócić żądania.
      if (tx) throw error;
      this.logger.error(`Nie udało się zapisać wpisu audytu ${entry.action}: ${String(error)}`);
    }
  }
}
