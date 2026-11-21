import { type HealthResponse, healthResponseSchema } from '@yardslot/shared';

/** Tymczasowy klient health-checku. W E2 zastąpi go warstwa `api/` oparta o TanStack Query. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch('/api/health', { signal: signal ?? null });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return healthResponseSchema.parse(await res.json());
}
