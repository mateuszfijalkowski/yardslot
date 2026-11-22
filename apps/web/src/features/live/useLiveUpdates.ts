import type { CurrentUser } from '@yardslot/shared';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { API_BASE, refreshSession } from '../../api/client';

/** Zbiera unieważnienia z serii zdarzeń w jedno odświeżenie (np. przełożenie = 2 dni naraz). */
function batched(qc: QueryClient, delayMs = 250) {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (key: readonly unknown[]) => {
    pending.add(JSON.stringify(key));
    timer ??= setTimeout(() => {
      for (const raw of pending)
        void qc.invalidateQueries({ queryKey: JSON.parse(raw) as unknown[] });
      pending.clear();
      timer = null;
    }, delayMs);
  };
}

const STAFF_ROLES = new Set(['DISPATCHER', 'GATE', 'ADMIN']);

export type LiveStatus = 'connecting' | 'live' | 'offline';

type Listeners = Record<string, (event: MessageEvent<string>) => void>;

/**
 * Kanał SSE z uwierzytelnieniem ciasteczkiem. Przeglądarka sama wznawia zerwane połączenie;
 * gdy serwer je zamknie (np. 401 po wygaśnięciu access tokenu – `EventSource` nie pokazuje kodu),
 * odświeżamy sesję i łączymy się ponownie z rosnącym odstępem. Zwraca funkcję zamykającą.
 */
function openChannel(path: string, listeners: Listeners, onStatus: (s: LiveStatus) => void) {
  let source: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let disposed = false;

  const connect = () => {
    source = new EventSource(`${API_BASE}${path}`, { withCredentials: true });
    source.addEventListener('ready', () => {
      attempt = 0;
      onStatus('live');
    });
    for (const [type, listener] of Object.entries(listeners)) {
      source.addEventListener(type, listener as EventListener);
    }
    source.onerror = () => {
      onStatus('offline');
      // Zerwane połączenie – przeglądarka wznowi je sama.
      if (!source || source.readyState !== EventSource.CLOSED) return;
      source.close();
      const delay = Math.min(30_000, 1_000 * 2 ** attempt++);
      retry = setTimeout(() => {
        void refreshSession().finally(() => {
          if (!disposed) connect();
        });
      }, delay);
    };
  };
  connect();
  return () => {
    disposed = true;
    if (retry) clearTimeout(retry);
    source?.close();
  };
}

/**
 * Odświeżanie na żywo (SSE, ADR 0013) – tylko po zalogowaniu (ADR 0015):
 * kanał dostępności (każda rola) – zmiana dnia unieważnia kalendarz i listy godzin;
 * kanał personelu – zmiany awizacji unieważniają listy i szczegóły. Zwraca stan kanału
 * personelu (wskaźnik w nagłówku); dla przewoźnika `null`.
 */
export function useLiveUpdates(user: CurrentUser | null | undefined): LiveStatus | null {
  const qc = useQueryClient();
  const [staffStatus, setStaffStatus] = useState<LiveStatus>('connecting');
  const signedIn = !!user && !user.mustChangePassword;
  const isStaff = signedIn && STAFF_ROLES.has(user.role);
  const invalidateRef = useRef<ReturnType<typeof batched> | null>(null);
  invalidateRef.current ??= batched(qc);

  useEffect(() => {
    if (!signedIn || typeof EventSource === 'undefined') return;
    const invalidate = invalidateRef.current!;
    return openChannel(
      '/availability/events',
      {
        'availability.changed': (event) => {
          const { date } = JSON.parse(event.data) as { date: string | null };
          invalidate(['availability', 'days']);
          invalidate(date ? ['availability', 'slots', date] : ['availability', 'slots']);
          // Przewoźnik: zmiana dostępności bywa skutkiem decyzji dyspozytora o jego awizacji.
          invalidate(['appointments', 'carrier']);
        },
      },
      () => undefined,
    );
  }, [signedIn]);

  useEffect(() => {
    if (!isStaff || typeof EventSource === 'undefined') return;
    const invalidate = invalidateRef.current!;
    return openChannel(
      '/staff/events',
      { 'appointment.changed': () => invalidate(['appointments']) },
      setStaffStatus,
    );
  }, [isStaff]);

  return isStaff ? staffStatus : null;
}
