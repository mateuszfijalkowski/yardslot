import type { CurrentUser, UserRole } from '@yardslot/shared';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { clearCookies, server } from '../test/msw';
import { AppProviders } from './AppProviders';
import { HomeRedirect } from './HomeRedirect';
import { createQueryClient } from './query-client';
import { RequireRole } from './RequireRole';

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

function signIn(role: UserRole, overrides: Partial<CurrentUser> = {}) {
  document.cookie = 'ys_csrf=test; path=/';
  server.use(
    http.get('/api/v1/auth/me', () =>
      HttpResponse.json({
        id: '00000000-0000-7000-8000-000000000001',
        email: 'konto@example.com',
        firstName: 'Test',
        lastName: 'Konto',
        role,
        carrierCompanyId: role === 'CARRIER' ? '00000000-0000-7000-8000-000000000077' : null,
        mustChangePassword: false,
        ...overrides,
      }),
    ),
  );
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <HomeRedirect /> },
      { path: '/logowanie', element: <p>Logowanie</p> },
      { path: '/rezerwacja', element: <p>Kalendarz rezerwacji</p> },
      { path: '/brama', element: <p>Brama</p> },
      {
        path: '/panel',
        element: (
          <RequireRole roles={['GATE']}>
            <p>Panel</p>
          </RequireRole>
        ),
      },
      { path: '/konto/haslo', element: <p>Zmiana hasła</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

describe('strona główna i ochrona tras (ADR 0015 – wszystko po zalogowaniu)', () => {
  it('bez logowania strona główna prowadzi do logowania', async () => {
    const router = renderAt('/');
    expect(await screen.findByText('Logowanie')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/logowanie');
  });

  it('przewoźnik trafia na kalendarz rezerwacji', async () => {
    signIn('CARRIER');
    renderAt('/');
    expect(await screen.findByText('Kalendarz rezerwacji')).toBeInTheDocument();
  });

  it('ochrona trafia na bramę', async () => {
    signIn('GATE');
    renderAt('/');
    expect(await screen.findByText('Brama')).toBeInTheDocument();
  });

  it('chroniona trasa bez logowania → logowanie z adresem powrotu', async () => {
    const router = renderAt('/panel');
    expect(await screen.findByText('Logowanie')).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/panel')}`);
  });

  it('konto z hasłem tymczasowym trafia na zmianę hasła', async () => {
    signIn('GATE', { mustChangePassword: true });
    const router = renderAt('/panel');
    expect(await screen.findByText('Zmiana hasła')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/konto/haslo');
  });
});
