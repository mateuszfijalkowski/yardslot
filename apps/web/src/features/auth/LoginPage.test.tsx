import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../app/AppProviders';
import { createQueryClient } from '../../app/query-client';
import { clearCookies, server } from '../../test/msw';
import { LoginPage } from './LoginPage';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

function renderLogin(initial = '/logowanie') {
  const router = createMemoryRouter(
    [
      { path: '/logowanie', element: <LoginPage /> },
      { path: '/panel', element: <p>Panel dyspozytora</p> },
      { path: '/panel/awizacje', element: <p>Tabela awizacji</p> },
    ],
    { initialEntries: [initial] },
  );
  render(
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

const SESSION = {
  user: {
    id: '00000000-0000-7000-8000-000000000001',
    email: 'dyspozytor@example.com',
    firstName: 'Anna',
    lastName: 'Testowa',
    role: 'DISPATCHER',
    carrierCompanyId: null,
    mustChangePassword: false,
  },
  accessTokenExpiresAt: '2026-12-01T10:15:00.000Z',
};

describe('LoginPage', () => {
  it('walidacja po stronie UI (polskie komunikaty) – bez wysyłania żądania', async () => {
    renderLogin();
    await userEvent.click(await screen.findByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByText('Niepoprawny adres e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Hasło jest wymagane.')).toBeInTheDocument();
  });

  it('błąd logowania z serwera pokazany jako alert', async () => {
    server.use(
      http.post('/api/v1/auth/login', () =>
        HttpResponse.json(
          {
            statusCode: 401,
            code: 'INVALID_CREDENTIALS',
            message: 'Nieprawidłowy e-mail lub hasło.',
          },
          { status: 401 },
        ),
      ),
    );
    renderLogin();
    await userEvent.type(await screen.findByLabelText(/^E-mail/), 'a@example.com');
    await userEvent.type(screen.getByLabelText(/^Hasło/), 'zle-haslo-123');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nieprawidłowy e-mail lub hasło.');
  });

  it('po zalogowaniu wraca na adres z `next` (tylko ścieżki wewnętrzne)', async () => {
    server.use(http.post('/api/v1/auth/login', () => HttpResponse.json(SESSION)));
    const router = renderLogin('/logowanie?next=%2Fpanel%2Fawizacje');
    await userEvent.type(await screen.findByLabelText(/^E-mail/), 'dyspozytor@example.com');
    await userEvent.type(screen.getByLabelText(/^Hasło/), 'Demo-haslo-2026!');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByText('Tabela awizacji')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/panel/awizacje');
  });

  it('ignoruje zewnętrzny adres w `next` (ochrona przed open redirect)', async () => {
    server.use(http.post('/api/v1/auth/login', () => HttpResponse.json(SESSION)));
    renderLogin('/logowanie?next=https%3A%2F%2Fevil.example.com');
    await userEvent.type(await screen.findByLabelText(/^E-mail/), 'dyspozytor@example.com');
    await userEvent.type(screen.getByLabelText(/^Hasło/), 'Demo-haslo-2026!');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByText('Panel dyspozytora')).toBeInTheDocument();
  });

  it('przycisk pokazuje i ukrywa hasło', async () => {
    renderLogin();
    const password = await screen.findByLabelText(/^Hasło/);
    expect(password).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Pokaż hasło' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});
