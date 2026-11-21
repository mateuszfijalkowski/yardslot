import type { ManageAppointmentResponse } from '@yardslot/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../app/AppProviders';
import { createQueryClient } from '../../app/query-client';
import { RequireRole } from '../../app/RequireRole';
import { clearCookies, server } from '../../test/msw';
import { ManagePage } from './ManagePage';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

const TOKEN = 'a'.repeat(43);
const URL_ = `/api/v1/public/appointments/manage/${TOKEN}`;

const VIEW: ManageAppointmentResponse = {
  referenceNumber: 'YS-2026-000123',
  status: 'CONFIRMED',
  type: 'DELIVERY',
  startAt: '2026-12-02T09:00:00.000Z',
  endAt: '2026-12-02T09:45:00.000Z',
  vehicleCount: 2,
  documentNumber: 'WZ/2026/1',
  vins: [],
  truckPlate: 'WX1234A',
  trailerPlate: null,
  driverName: null,
  driverPhone: null,
  contactName: 'Jan Testowy',
  companyName: 'Fikcyjny Transport',
  carrierNote: null,
  checkInCode: 'KJWY99SH',
  yard: {
    id: '00000000-0000-7000-8000-000000000009',
    name: 'Plac Demo',
    address: 'ul. Przykładowa 1',
    timezone: 'Europe/Warsaw',
    maxVehiclesPerAppointment: 10,
  },
  permissions: { canEditDetails: true, canReschedule: true, canCancel: true },
  changeCutoffAt: '2026-12-02T07:00:00.000Z',
};

function renderAt(path: string, routes = [{ path: '/zarzadzaj/:token', element: <ManagePage /> }]) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

describe('ManagePage (link zarządzania)', () => {
  it('pokazuje awizację, kod wjazdu, plik .ics i termin zmian', async () => {
    server.use(http.get(URL_, () => HttpResponse.json(VIEW)));
    renderAt(`/zarzadzaj/${TOKEN}`);
    expect(await screen.findByText('YS-2026-000123')).toBeInTheDocument();
    expect(screen.getByText('KJWY99SH')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dodaj do kalendarza (.ics)' })).toHaveAttribute(
      'href',
      `${URL_}/ics`,
    );
    expect(screen.getByText(/możesz zmienić lub anulować samodzielnie do/)).toBeInTheDocument();
  });

  it('wygasły link → czytelny komunikat zamiast błędu', async () => {
    server.use(
      http.get(URL_, () =>
        HttpResponse.json(
          { statusCode: 410, code: 'LINK_EXPIRED', message: 'Link wygasł.' },
          { status: 410 },
        ),
      ),
    );
    renderAt(`/zarzadzaj/${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'Link wygasł' })).toBeInTheDocument();
  });

  it('po terminie zmian: bez przycisków przełożenia i anulowania', async () => {
    server.use(
      http.get(URL_, () =>
        HttpResponse.json({
          ...VIEW,
          permissions: { canEditDetails: true, canReschedule: false, canCancel: false },
        }),
      ),
    );
    renderAt(`/zarzadzaj/${TOKEN}`);
    expect(await screen.findByText(/Minął czas na samodzielną zmianę/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zmień termin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Anuluj awizację' })).not.toBeInTheDocument();
  });

  it('anulowanie z potwierdzeniem w oknie', async () => {
    let deleted = false;
    server.use(
      http.get(URL_, () => HttpResponse.json(VIEW)),
      http.delete(URL_, () => {
        deleted = true;
        return HttpResponse.json({
          ...VIEW,
          status: 'CANCELLED',
          checkInCode: null,
          permissions: { canEditDetails: false, canReschedule: false, canCancel: false },
        });
      }),
    );
    renderAt(`/zarzadzaj/${TOKEN}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Anuluj awizację' }));
    const dialog = await screen.findByRole('dialog', { name: 'Czy na pewno anulować awizację?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Anuluj awizację' }));
    expect(await screen.findByText(/Ta awizacja jest zamknięta/)).toBeInTheDocument();
    expect(deleted).toBe(true);
  });

  it('uzupełnienie VIN-ów wysyła tylko zmienione pola', async () => {
    let body: unknown = null;
    server.use(
      http.get(URL_, () => HttpResponse.json(VIEW)),
      http.patch(URL_, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...VIEW, vins: ['1M8GDM9AXKP042788'] });
      }),
    );
    renderAt(`/zarzadzaj/${TOKEN}`);
    await userEvent.type(await screen.findByLabelText(/Numery VIN/), '1M8GDM9AXKP042788');
    await userEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));
    await screen.findByText('Zapisano dane awizacji');
    expect(body).toEqual({ vins: ['1M8GDM9AXKP042788'] });
  });
});

describe('RequireRole – hasło tymczasowe', () => {
  it('konto z hasłem tymczasowym trafia na zmianę hasła', async () => {
    document.cookie = 'ys_csrf=test; path=/';
    server.use(
      http.get('/api/v1/auth/me', () =>
        HttpResponse.json({
          id: '00000000-0000-7000-8000-000000000001',
          email: 'nowy@example.com',
          firstName: 'Nowy',
          lastName: 'Pracownik',
          role: 'GATE',
          carrierCompanyId: null,
          mustChangePassword: true,
        }),
      ),
    );
    const router = renderAt('/panel', [
      {
        path: '/panel',
        element: (
          <RequireRole roles={['GATE']}>
            <p>Panel</p>
          </RequireRole>
        ),
      },
      { path: '/konto/haslo', element: <p>Zmiana hasła</p> },
    ]);
    expect(await screen.findByText('Zmiana hasła')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/konto/haslo');
  });
});
