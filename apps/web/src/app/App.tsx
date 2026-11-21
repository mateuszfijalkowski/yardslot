import { useEffect, useState } from 'react';
import { fetchHealth } from '../api/health';
import { pl } from '../i18n/pl';
import styles from './App.module.scss';

type ApiState = 'checking' | 'ok' | 'down';

/**
 * Szkielet aplikacji z E0B: potwierdza, że front, wspólny pakiet i API są połączone.
 * Właściwy layout, routing i design system powstają w E2 (po wyborze kierunku wizualnego).
 */
export function App() {
  const [apiState, setApiState] = useState<ApiState>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then(() => setApiState('ok'))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.warn('Health check failed', error);
          setApiState('down');
        }
      });
    return () => controller.abort();
  }, []);

  const label = {
    checking: pl.system.apiChecking,
    ok: pl.system.apiOk,
    down: pl.system.apiDown,
  }[apiState];

  return (
    <main className={styles.shell}>
      <h1 className={styles.title}>{pl.app.name}</h1>
      <p className={styles.tagline}>{pl.app.tagline}</p>
      <p className={styles.status} role="status" data-state={apiState}>
        {pl.system.apiStatusLabel}: <strong>{label}</strong>
      </p>
    </main>
  );
}
