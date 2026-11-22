import type { AppointmentResponse, YardInfoResponse } from '@yardslot/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../app/AppProviders';
import { createQueryClient } from '../../app/query-client';
import { clearCookies, server } from '../../test/msw';
import { ConfirmationPage } from '../booking/ConfirmationPage';
import { CarrierAppointmentDrawer } from './CarrierAppointmentDrawer';

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

const ID = '00000000-0000-7000-8000-000000000123';
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const APPOINTMENT: AppointmentResponse = {
  id: ID,
  referenceNumber: 'YS-2026-000123',
  yardId: '00000000-0000-7000-8000-000000000009',
  type: 'DELIVERY',
  status: 'CONFIRMED',
  startAt: inDays(3),
  endAt: inDays(3.03),
  vehicleCount: 2,
  documentNumber: 'WZ/2026/1',
  vins: [],
  truckPlate: 'WX1234A',
  trailerPlate: null,
  driverName: null,
  driverPhone: null,
  contactName: 'Jan Testowy',
  contactEmail: 'jan.testowy@example.com',
  carrierCompany: { id: '00000000-0000-7000-8000-000000000077', name: 'Fikcyjny Transport' },
  carrierNote: null,
  arrivedLate: false,
  checkedInAt: null,
  completedAt: null,
  cancelledAt: null,
  checkInCode: 'KJWY99SH',
  createdAt: inDays(-1),
  updatedAt: inDays(-1),
};

const YARD: YardInfoResponse = {
  id: APPOINTMENT.yardId,
  name: 'Plac Demo',
  address: 'ul. Przykładowa 1',
  timezone: 'Europe/Warsaw',
  slotGranularityMinutes: 15,
  maxVehiclesPerAppointment: 10,
  bookingHorizonDays: 21,
  minLeadTimeHours: 2,
  cancellationCutoffHours: 2,
  requireDispatcherApproval: false,
  operatingHours: [],
};

const DETAIL_URL = `/api/v1/carrier/appointments/${ID}`;

function renderRoutes(path: string, routes: Parameters<typeof createMemoryRouter>[0]) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

const drawerRoute = [
  { path: '/przewoznik', element: <CarrierAppointmentDrawer id={ID} onClose={() => undefined} /> },
];

describe('Szczegóły awizacji przewoźnika (szuflada)', () => {
  beforeEach(() => {
    server.use(http.get('/api/v1/availability/yard', () => HttpResponse.json(YARD)));
  });

  it('potwierdzona: kod wjazdu z QR i plik .ics do kalendarza', async () => {
    server.use(http.get(DETAIL_URL, () => HttpResponse.json(APPOINTMENT)));
    renderRoutes('/przewoznik', drawerRoute);
    expect(await screen.findByText('KJWY99SH')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Dodaj do kalendarza/ })).toHaveAttribute(
      'href',
      `/api/v1/carrier/appointments/${ID}/ics`,
    );
  });

  it('uzupełnienie VIN-ów wysyła tylko zmienione pola; komunikat mimo odświeżenia awizacji', async () => {
    let body: unknown = null;
    // Jak prawdziwe API: po zapisie awizacja ma nowe updatedAt – szuflada montuje formularz od nowa.
    let current = APPOINTMENT;
    server.use(
      http.get(DETAIL_URL, () => HttpResponse.json(current)),
      http.patch(DETAIL_URL, async ({ request }) => {
        body = await request.json();
        current = { ...APPOINTMENT, vins: ['1M8GDM9AXKP042788'], updatedAt: inDays(0) };
        return HttpResponse.json(current);
      }),
    );
    renderRoutes('/przewoznik', drawerRoute);
    await userEvent.type(await screen.findByLabelText(/Numery VIN/), '1M8GDM9AXKP042788');
    await userEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));
    await screen.findByText('Zapisano dane awizacji');
    expect(body).toEqual({ vins: ['1M8GDM9AXKP042788'] });
  });

  it('anulowanie z potwierdzeniem w oknie', async () => {
    let cancelled = false;
    server.use(
      http.get(DETAIL_URL, () =>
        HttpResponse.json(cancelled ? { ...APPOINTMENT, status: 'CANCELLED' } : APPOINTMENT),
      ),
      http.post(`${DETAIL_URL}/cancel`, () => {
        cancelled = true;
        return HttpResponse.json({ ...APPOINTMENT, status: 'CANCELLED' });
      }),
    );
    renderRoutes('/przewoznik', drawerRoute);
    await userEvent.click(await screen.findByRole('button', { name: 'Anuluj awizację' }));
    const dialog = await screen.findByRole('dialog', { name: 'Anulować awizację?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Anuluj awizację' }));
    expect(cancelled).toBe(true);
  });

  it('po terminie zmian: bez przełożenia i anulowania', async () => {
    server.use(
      http.get(DETAIL_URL, () =>
        HttpResponse.json({ ...APPOINTMENT, startAt: inDays(0.04), endAt: inDays(0.07) }),
      ),
    );
    renderRoutes('/przewoznik', drawerRoute);
    expect(await screen.findByText(/Minął czas na samodzielną zmianę/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Anuluj awizację' })).not.toBeInTheDocument();
  });
});

describe('Potwierdzenie rezerwacji (W10)', () => {
  const route = [{ path: '/rezerwacja/potwierdzenie/:id', element: <ConfirmationPage /> }];
  beforeEach(() => {
    server.use(http.get('/api/v1/availability/yard', () => HttpResponse.json(YARD)));
  });

  it('potwierdzona: numer, status, kod wjazdu i link do panelu', async () => {
    server.use(http.get(DETAIL_URL, () => HttpResponse.json(APPOINTMENT)));
    renderRoutes(`/rezerwacja/potwierdzenie/${ID}`, route);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Awizacja potwierdzona' }),
    ).toBeInTheDocument();
    expect(screen.getByText('KJWY99SH')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Szczegóły w panelu/ })).toHaveAttribute(
      'href',
      `/przewoznik?awizacja=${ID}`,
    );
  });

  it('czeka na zatwierdzenie: bez kodu wjazdu, z wyjaśnieniem', async () => {
    server.use(
      http.get(DETAIL_URL, () =>
        HttpResponse.json({ ...APPOINTMENT, status: 'PENDING_VERIFICATION' }),
      ),
    );
    renderRoutes(`/rezerwacja/potwierdzenie/${ID}`, route);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Awizacja czeka na zatwierdzenie' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('KJWY99SH')).not.toBeInTheDocument();
    expect(screen.getByText(/pojawi się po zatwierdzeniu/)).toBeInTheDocument();
  });
});
