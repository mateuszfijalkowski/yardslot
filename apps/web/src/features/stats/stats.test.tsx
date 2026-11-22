import type { StatsSummaryResponse, YardInfoResponse } from '@yardslot/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../app/AppProviders';
import { createQueryClient } from '../../app/query-client';
import { clearCookies, server } from '../../test/msw';
import { StatsPage } from './StatsPage';
import { labelStep, niceMax, occupancyHours, percent, presetOf, presetRange } from './stats-data';

describe('statystyki – funkcje pomocnicze', () => {
  it('zakresy gotowe i rozpoznanie zakresu własnego', () => {
    expect(presetRange('last7', '2026-12-10')).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(presetRange('next14', '2026-12-10')).toEqual({ from: '2026-12-10', to: '2026-12-23' });
    expect(presetOf('2026-11-11', '2026-12-10', '2026-12-10')).toBe('last30');
    expect(presetOf('2026-12-01', '2026-12-05', '2026-12-10')).toBeNull();
  });

  it('oś w okrągłych wartościach, procenty, godziny mapy, gęstość etykiet', () => {
    expect([0, 1, 3, 7, 12, 48, 230].map(niceMax)).toEqual([1, 1, 5, 10, 20, 50, 500]);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 0)).toBe(0);
    expect(
      occupancyHours([
        { weekday: 1, hour: 8, count: 1 },
        { weekday: 3, hour: 11, count: 2 },
      ]),
    ).toEqual([8, 9, 10, 11]);
    expect(occupancyHours([])).toHaveLength(16);
    expect(labelStep(7)).toBe(1);
    expect(labelStep(90)).toBe(12);
  });
});

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  clearCookies();
});
afterAll(() => server.close());

const YARD: YardInfoResponse = {
  id: '00000000-0000-7000-8000-000000000009',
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

const SUMMARY: StatsSummaryResponse = {
  from: '2026-12-01',
  to: '2026-12-02',
  timezone: 'Europe/Warsaw',
  totals: { appointments: 3, vehicles: 12500, avgVehicles: 2.5, cancelled: 1, rejected: 0 },
  daily: [
    { date: '2026-12-01', delivery: 1, pickup: 1 },
    { date: '2026-12-02', delivery: 1, pickup: 0 },
  ],
  occupancy: [{ weekday: 2, hour: 10, count: 2 }],
  punctuality: { onTime: 5, late: 2, noShow: 1 },
  topCarriers: [
    {
      id: '00000000-0000-7000-8000-000000000071',
      name: 'Fikcyjny Transport',
      appointments: 2,
      vehicles: 5,
    },
  ],
  leadTime: [
    { bucket: 'UNDER_1_DAY', count: 1 },
    { bucket: 'DAYS_1_3', count: 2 },
    { bucket: 'DAYS_3_7', count: 0 },
    { bucket: 'OVER_7_DAYS', count: 0 },
  ],
  generatedAt: '2026-12-02T10:00:00.000Z',
};

function renderPage(summary: StatsSummaryResponse, onQuery?: (url: URL) => void) {
  server.use(
    http.get('/api/v1/availability/yard', () => HttpResponse.json(YARD)),
    http.get('/api/v1/stats/summary', ({ request }) => {
      onQuery?.(new URL(request.url));
      return HttpResponse.json(summary);
    }),
  );
  const router = createMemoryRouter([{ path: '/panel/statystyki', element: <StatsPage /> }], {
    initialEntries: ['/panel/statystyki?od=2026-12-01&do=2026-12-02'],
  });
  render(
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

describe('StatsPage', () => {
  it('kafelki, legenda serii, punktualność z etykietami i tabela danych', async () => {
    renderPage(SUMMARY);
    expect(await screen.findByText('Średnio aut na awizację')).toBeInTheDocument();
    // Polski format liczb (separator tysięcy, przecinek dziesiętny).
    expect(screen.getByText(/^12\s500$/)).toBeInTheDocument();
    expect(screen.getByText('2,5')).toBeInTheDocument();

    const daily = screen
      .getByRole('heading', { name: 'Awizacje dziennie wg typu' })
      .closest('section')!;
    // Dwie serie → legenda z nazwami (tożsamość nie tylko kolorem).
    expect(within(daily).getAllByText('Dostawa').length).toBeGreaterThan(0);
    expect(within(daily).getAllByText('Odbiór').length).toBeGreaterThan(0);

    // Punktualność: każda kategoria z etykietą, liczbą i procentem.
    expect(screen.getByText('Spóźnione')).toBeInTheDocument();
    expect(screen.getByText('(25%)')).toBeInTheDocument();

    // Tabela danych pod wykresem.
    await userEvent.click(within(daily).getByText('Pokaż dane w tabeli'));
    expect(within(daily).getByRole('table', { name: 'Awizacje dziennie wg typu' })).toBeVisible();
    expect(screen.getAllByText('Fikcyjny Transport').length).toBeGreaterThan(0);
  });

  it('podpowiedź po najechaniu na komórkę mapy obłożenia', async () => {
    renderPage(SUMMARY);
    await screen.findByRole('heading', { name: 'Mapa obłożenia' });
    const heatmap = document.querySelector('[class*="heatmap"]')!;
    const cells = heatmap.querySelectorAll('[class*="cell"]:not([class*="cellEmpty"])');
    expect(cells).toHaveLength(1);
    fireEvent.pointerEnter(cells[0]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('wt 10:00–11:00 · 2 awizacje');
  });

  it('zmiana zakresu na gotowy wybór → nowe zapytanie', async () => {
    const queries: string[] = [];
    renderPage(SUMMARY, (url) =>
      queries.push(`${url.searchParams.get('from')}..${url.searchParams.get('to')}`),
    );
    await screen.findByText('Średnio aut na awizację');
    await userEvent.click(screen.getByRole('radio', { name: 'Ostatnie 7 dni' }));
    await vi.waitFor(() => expect(queries.length).toBeGreaterThan(1));
    expect(queries[0]).toBe('2026-12-01..2026-12-02');
  });

  it('pusty zakres → komunikat zamiast wykresów', async () => {
    renderPage({
      ...SUMMARY,
      totals: { appointments: 0, vehicles: 0, avgVehicles: 0, cancelled: 0, rejected: 0 },
      punctuality: { onTime: 0, late: 0, noShow: 0 },
    });
    expect(await screen.findByText('Brak awizacji w wybranym zakresie.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mapa obłożenia' })).not.toBeInTheDocument();
  });
});
