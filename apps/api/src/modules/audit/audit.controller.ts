import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AuditLogEntry,
  auditLogListResponseSchema,
  type AuditLogQuery,
  auditLogQuerySchema,
} from '@yardslot/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

class AuditLogQueryDto extends createZodDto(auditLogQuerySchema) {}
class AuditLogListResponseDto extends createZodDto(auditLogListResponseSchema) {}
class AuditActionsResponseDto extends createZodDto(z.array(z.string())) {}

const DAY = 86_400_000;

/** Log audytowy: logowania, akcje personelu i admina, zmiany konfiguracji. */
@ApiTags('admin')
@ApiCookieAuth()
@Roles('ADMIN')
@Controller('admin/audit-log')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Log audytowy (filtry, paginacja – najnowsze najpierw)',
    description: '`action` dokładnie albo prefiks z gwiazdką, np. `auth.*`, `admin.*`.',
  })
  @ZodResponse({ type: AuditLogListResponseDto, status: 200, description: 'Strona wpisów' })
  async list(@Query() query: AuditLogQueryDto) {
    const where = this.where(query);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { actor: { select: { id: true, email: true, firstName: true, lastName: true } } },
      }),
    ]);
    const items: AuditLogEntry[] = rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      actor: r.actor,
      ip: r.ip,
      metadata:
        r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
          ? (r.metadata as Record<string, unknown>)
          : {},
      createdAt: r.createdAt.toISOString(),
    }));
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  @Get('actions')
  @ApiOperation({ summary: 'Rodzaje akcji występujące w logu (do filtra)' })
  @ZodResponse({ type: AuditActionsResponseDto, status: 200, description: 'Akcje' })
  async actions() {
    const rows = await this.prisma.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    });
    return rows.map((r) => r.action);
  }

  private where(query: AuditLogQuery): Prisma.AuditLogWhereInput {
    const action = query.action?.endsWith('*')
      ? { startsWith: query.action.slice(0, -1) }
      : query.action;
    return {
      ...(action && { action }),
      ...(query.entityType && { entityType: query.entityType }),
      ...(query.actorUserId && { actorUserId: query.actorUserId }),
      ...(query.entityId && { entityId: query.entityId }),
      ...((query.from || query.to) && {
        createdAt: {
          ...(query.from && { gte: new Date(`${query.from}T00:00:00.000Z`) }),
          ...(query.to && { lt: new Date(Date.parse(`${query.to}T00:00:00.000Z`) + DAY) }),
        },
      }),
    };
  }
}
