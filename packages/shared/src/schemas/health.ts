import { z } from 'zod';

export const dependencyStateSchema = z.enum(['up', 'down']);

/**
 * Odpowiedź `GET /api/health`. `degraded` = proces działa, ale zależność (np. baza) nie odpowiada.
 * Redis dojdzie do `checks`, gdy API zacznie go używać (kolejki, E3).
 */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
  version: z.string(),
  checks: z.object({
    database: dependencyStateSchema,
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
