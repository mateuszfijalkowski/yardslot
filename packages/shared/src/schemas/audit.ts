import { z } from 'zod';
import { isoDateSchema, paginatedSchema, paginationQuerySchema, uuidSchema } from './common.js';

/** `GET /admin/audit-log` – filtry logu audytowego. */
export const auditLogQuerySchema = paginationQuerySchema
  .extend({
    /** Dokładna akcja (np. `auth.login.failed`) albo prefiks z `*` (np. `admin.*`). */
    action: z.string().trim().max(100).optional(),
    entityType: z.string().trim().max(50).optional(),
    actorUserId: uuidSchema.optional(),
    entityId: uuidSchema.optional(),
    /** Dzień wpisu (UTC), włącznie. */
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.to >= q.from, {
    path: ['to'],
    message: 'Data „do” nie może być przed „od”.',
  });
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogEntrySchema = z.object({
  id: uuidSchema,
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  actor: z
    .object({
      id: uuidSchema,
      email: z.string(),
      firstName: z.string(),
      lastName: z.string(),
    })
    .nullable(),
  ip: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});
export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;

export const auditLogListResponseSchema = paginatedSchema(auditLogEntrySchema);
export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>;
