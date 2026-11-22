import type { ApiError as ApiErrorBody } from '@yardslot/shared';
import type { z } from 'zod';

/**
 * Klient REST API (ADR 0009):
 * - ciasteczka sesji wysyła przeglądarka (front i API pod jednym originem – proxy Vite / nginx),
 * - żądania zmieniające stan dostają nagłówek `X-CSRF-Token` z ciasteczka `ys_csrf`,
 * - przy 401 jedno odświeżenie sesji (wspólne dla równoległych żądań) i ponowienie żądania,
 * - błędy jako `ApiError` z kodem i polskim komunikatem z serwera,
 * - odpowiedź walidowana wspólnym schematem zod (kontrakt front ↔ back).
 */
export const API_BASE = '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, body: Partial<ApiErrorBody> | null) {
    super(body?.message ?? 'Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code ?? (status === 0 ? 'NETWORK_ERROR' : 'UNKNOWN');
    this.details = body?.details;
  }
}

/** Błąd pola z odpowiedzi 422 (`details: [{ path, message }]`). */
export interface FieldIssue {
  path: string;
  code: string;
  message: string;
}

export function fieldIssues(error: unknown): FieldIssue[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return [];
  return error.details as FieldIssue[];
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const found = document.cookie.split('; ').find((c) => c.startsWith(prefix));
  return found ? decodeURIComponent(found.slice(prefix.length)) : undefined;
}

type QueryValue = string | number | boolean | undefined | null | readonly string[];

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) (value as readonly string[]).forEach((v) => params.append(key, v));
    else params.set(key, String(value));
  }
  const qs = params.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ''}`;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/** Odświeżenie sesji – jedno na raz; równoległe żądania czekają na ten sam wynik. */
export function refreshSession(): Promise<boolean> {
  // Bez ciasteczka CSRF nie ma sesji do odświeżenia (niezalogowany) – nie wysyłamy zbędnego żądania.
  if (!readCookie('ys_csrf')) return Promise.resolve(false);
  refreshInFlight ??= (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': readCookie('ys_csrf') ?? '' },
      });
      // 409 REFRESH_RACE: inna karta właśnie odświeżyła – ciasteczka są już nowe.
      return res.ok || res.status === 409;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  schema?: z.ZodType<T>;
  signal?: AbortSignal;
  /** Czy przy 401 próbować odświeżyć sesję (wyłączone dla /auth/*). */
  retryOn401?: boolean;
}

export async function api<T = unknown>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (UNSAFE.has(method)) {
    const csrf = readCookie('ys_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: 'same-origin',
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
      ...(options.signal && { signal: options.signal }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, null);
  }

  const retry = options.retryOn401 ?? !path.startsWith('/auth/');
  if (res.status === 401 && retry && (await refreshSession())) {
    return api(path, { ...options, retryOn401: false });
  }
  if (!res.ok)
    throw new ApiError(res.status, (await parseBody(res)) as Partial<ApiErrorBody> | null);
  if (res.status === 204) return undefined as T;
  const data = await parseBody(res);
  return options.schema ? options.schema.parse(data) : (data as T);
}
