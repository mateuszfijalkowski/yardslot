import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { IconSetContext, readStoredIconSet } from './components/icons/icon-set';
import { Spinner } from './components/ui/Spinner';
import { ToastProvider } from './components/ui/ToastProvider';
import './styles/fonts';
import './styles/global.scss';
import { ThemeProvider } from './theme/ThemeProvider';

/**
 * Podgląd design systemu: zawsze w trybie dev, w buildzie tylko z VITE_ENABLE_DEV_UI=true.
 * Ładowany leniwie – nie trafia do głównej paczki aplikacji. (Routing aplikacji – E2b.)
 */
const devUiEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_UI === 'true';
// eslint-disable-next-line react-refresh/only-export-components -- punkt wejścia aplikacji, bez HMR komponentu
const DevUiPage = lazy(() => import('./dev-ui/DevUiPage').then((m) => ({ default: m.DevUiPage })));

const root = document.getElementById('root');
if (!root) {
  throw new Error('Brak elementu #root w index.html');
}

const isDevUi = devUiEnabled && window.location.pathname.replace(/\/$/, '') === '/dev/ui';

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <IconSetContext.Provider value={readStoredIconSet()}>
          {isDevUi ? (
            <Suspense fallback={<Spinner label />}>
              <DevUiPage />
            </Suspense>
          ) : (
            <App />
          )}
        </IconSetContext.Provider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
