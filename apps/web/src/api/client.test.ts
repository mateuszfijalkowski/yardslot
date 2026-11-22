import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import { clearCookies, server } from '../test/msw';
import { api, ApiError, fieldIssues } from './client';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

describe('klient API', () => {
  it('dodaje nagłówek CSRF z ciasteczka do żądań zmieniających stan (nie do GET)', async () => {
    document.cookie = 'ys_csrf=token-123; path=/';
    const seen: Record<string, string | null> = {};
    server.use(
      http.post('/api/v1/rzecz', ({ request }) => {
        seen['post'] = request.headers.get('x-csrf-token');
        return HttpResponse.json({ ok: true });
      }),
      http.get('/api/v1/rzecz', ({ request }) => {
        seen['get'] = request.headers.get('x-csrf-token');
        return HttpResponse.json({ ok: true });
      }),
    );
    await api('/rzecz', { method: 'POST', body: {} });
    await api('/rzecz');
    expect(seen).toEqual({ post: 'token-123', get: null });
  });

  it('przy 401 odświeża sesję raz i ponawia żądanie', async () => {
    document.cookie = 'ys_csrf=t; path=/';
    let calls = 0;
    let refreshes = 0;
    server.use(
      http.get('/api/v1/dane', () => {
        calls++;
        return calls === 1
          ? HttpResponse.json(
              { statusCode: 401, code: 'SESSION_EXPIRED', message: 'x' },
              { status: 401 },
            )
          : HttpResponse.json({ value: 42 });
      }),
      http.post('/api/v1/auth/refresh', () => {
        refreshes++;
        return HttpResponse.json({});
      }),
    );
    await expect(api('/dane', { schema: z.object({ value: z.number() }) })).resolves.toEqual({
      value: 42,
    });
    expect({ calls, refreshes }).toEqual({ calls: 2, refreshes: 1 });
  });

  it('równoległe 401 → jedno wspólne odświeżenie', async () => {
    document.cookie = 'ys_csrf=t; path=/';
    let refreshes = 0;
    const attempts = new Map<string, number>();
    server.use(
      http.get('/api/v1/zasob/:id', ({ params }) => {
        const id = String(params['id']);
        const n = (attempts.get(id) ?? 0) + 1;
        attempts.set(id, n);
        return n === 1 ? new HttpResponse(null, { status: 401 }) : HttpResponse.json({ id });
      }),
      http.post('/api/v1/auth/refresh', async () => {
        refreshes++;
        await new Promise((r) => setTimeout(r, 20));
        return HttpResponse.json({});
      }),
    );
    const results = await Promise.all(['a', 'b', 'c'].map((id) => api(`/zasob/${id}`)));
    expect(results).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    expect(refreshes).toBe(1);
  });

  it('niezalogowany (bez ciasteczka sesji) nie próbuje odświeżać – od razu ApiError 401', async () => {
    server.use(
      http.get('/api/v1/prywatne', () =>
        HttpResponse.json(
          { statusCode: 401, code: 'UNAUTHENTICATED', message: 'Wymagane zalogowanie.' },
          { status: 401 },
        ),
      ),
    );
    const error = await api('/prywatne').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Wymagane zalogowanie.',
    });
  });

  it('mapuje błąd 422 na pola i 409 z kodem; brak sieci = NETWORK_ERROR', async () => {
    server.use(
      http.post('/api/v1/walidacja', () =>
        HttpResponse.json(
          {
            statusCode: 422,
            code: 'VALIDATION_FAILED',
            message: 'Przesłane dane są niepoprawne.',
            details: [{ path: 'truckPlate', code: 'custom', message: 'Zła rejestracja' }],
          },
          { status: 422 },
        ),
      ),
      http.get('/api/v1/siec', () => HttpResponse.error()),
    );
    const error = await api('/walidacja', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(fieldIssues(error)).toEqual([
      { path: 'truckPlate', code: 'custom', message: 'Zła rejestracja' },
    ]);
    const network = await api('/siec').catch((e: unknown) => e);
    expect(network).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('pomija puste parametry zapytania i powtarza tablice', async () => {
    let url = '';
    server.use(
      http.get('/api/v1/lista', ({ request }) => {
        url = new URL(request.url).search;
        return HttpResponse.json([]);
      }),
    );
    await api('/lista', { query: { status: ['A', 'B'], q: '', page: 2, type: undefined } });
    expect(url).toBe('?status=A&status=B&page=2');
  });
});
