import { z } from 'zod';

/** Odpowiedź `GET /api/health`. Rozszerzana w E1 o stan bazy i Redisa. */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
  version: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
