import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { RequireRole } from './RequireRole';
import { Spinner } from '../components/ui/Spinner';
import { NotFoundPage, RouteErrorPage } from './StatusPages';

/**
 * Trasy aplikacji. Widoki ładowane leniwie (osobne fragmenty paczki) – strona publiczna nie pobiera
 * kodu panelu dyspozytora. Adresy po polsku (widoczne dla użytkownika), kod po angielsku.
 */
const devUiEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_UI === 'true';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    // Pierwsze wejście na leniwie ładowaną trasę – spinner zamiast pustej strony.
    hydrateFallbackElement: <Spinner label />,
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('../features/public/PublicCalendarPage')).PublicCalendarPage,
        }),
      },
      {
        path: 'rezerwacja',
        lazy: async () => ({
          Component: (await import('../features/booking/BookingPage')).BookingPage,
        }),
      },
      {
        path: 'potwierdzenie',
        lazy: async () => ({
          Component: (await import('../features/booking/ConfirmationPage')).ConfirmationPage,
        }),
      },
      {
        // Link z maila gościa – token w ścieżce (nagłówek Referrer-Policy: no-referrer w helmet).
        path: 'zarzadzaj/:token',
        lazy: async () => ({
          Component: (await import('../features/manage/ManagePage')).ManagePage,
        }),
      },
      {
        path: 'logowanie',
        lazy: async () => ({ Component: (await import('../features/auth/LoginPage')).LoginPage }),
      },
      {
        path: 'konto/haslo',
        lazy: async () => {
          const { ChangePasswordPage } = await import('../features/auth/ChangePasswordPage');
          return {
            Component: () => (
              <RequireRole>
                <ChangePasswordPage />
              </RequireRole>
            ),
          };
        },
      },
      {
        path: 'przewoznik',
        lazy: async () => {
          const { CarrierLayout } = await import('../features/carrier/CarrierLayout');
          return {
            Component: () => (
              <RequireRole roles={['CARRIER']}>
                <CarrierLayout />
              </RequireRole>
            ),
          };
        },
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('../features/carrier/CarrierAppointmentsPage'))
                .CarrierAppointmentsPage,
            }),
          },
          {
            path: 'flota',
            lazy: async () => ({
              Component: (await import('../features/carrier/FleetPage')).FleetPage,
            }),
          },
          {
            path: 'firma',
            lazy: async () => ({
              Component: (await import('../features/carrier/CompanyPage')).CompanyPage,
            }),
          },
        ],
      },
      {
        path: 'panel',
        lazy: async () => {
          const { PanelLayout } = await import('../features/dispatcher/PanelLayout');
          return {
            Component: () => (
              <RequireRole roles={['DISPATCHER', 'GATE']}>
                <PanelLayout />
              </RequireRole>
            ),
          };
        },
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('../features/dispatcher/DispatcherCalendarPage'))
                .DispatcherCalendarPage,
            }),
          },
          {
            path: 'weryfikacja',
            lazy: async () => {
              const { QueuePage } = await import('../features/dispatcher/QueuePage');
              return {
                Component: () => (
                  <RequireRole roles={['DISPATCHER']}>
                    <QueuePage />
                  </RequireRole>
                ),
              };
            },
          },
          {
            path: 'awizacje',
            lazy: async () => ({
              Component: (await import('../features/dispatcher/AppointmentsPage')).AppointmentsPage,
            }),
          },
        ],
      },
      {
        path: 'brama',
        lazy: async () => {
          const { GatePage } = await import('../features/gate/GatePage');
          return {
            Component: () => (
              <RequireRole roles={['GATE', 'DISPATCHER']}>
                <GatePage />
              </RequireRole>
            ),
          };
        },
      },
      {
        path: 'admin',
        lazy: async () => {
          const { AdminLayout } = await import('../features/admin/AdminLayout');
          return {
            Component: () => (
              <RequireRole roles={['ADMIN']}>
                <AdminLayout />
              </RequireRole>
            ),
          };
        },
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('../features/admin/UsersPage')).UsersPage,
            }),
          },
          {
            path: 'przewoznicy',
            lazy: async () => ({
              Component: (await import('../features/admin/CarriersPage')).CarriersPage,
            }),
          },
          {
            path: 'plac',
            lazy: async () => ({
              Component: (await import('../features/admin/YardPage')).YardPage,
            }),
          },
          {
            path: 'audyt',
            lazy: async () => ({
              Component: (await import('../features/admin/AuditPage')).AuditPage,
            }),
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  ...(devUiEnabled
    ? [
        {
          path: '/dev/ui',
          hydrateFallbackElement: <Spinner label />,
          lazy: async () => ({ Component: (await import('../dev-ui/DevUiPage')).DevUiPage }),
        },
      ]
    : []),
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
