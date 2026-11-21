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

/**
 * Odświeżanie na żywo (SSE): kanał publiczny – zmiana dostępności dnia unieważnia
 * kalendarz i listy godzin; kanał personelu – zmiany awizacji unieważniają listy i szczegóły.
 * Przeglądarka sama wznawia zerwane połączenie; po 401 (wygasła sesja) – odświeżenie sesji
 * i ponowne połączenie z rosnącym odstępem. Zwraca stan kanału personelu (wskaźnik w nagłówku).
 */
export function useLiveUpdates(user: CurrentUser | null | undefined): LiveStatus | null {
  const qc = useQueryClient();
  const [staffStatus, setStaffStatus] = useState<LiveStatus>('connecting');
  const isStaff = !!user && STAFF_ROLES.has(user.role) && !user.mustChangePassword;
  const invalidateRef = useRef<ReturnType<typeof batched> | null>(null);
  invalidateRef.current ??= batched(qc);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const invalidate = invalidateRef.current!;
    const source = new EventSource(`${API_BASE}/public/events`);
    source.addEventListener('availability.changed', (event) => {
      const { date } = JSON.parse((event as MessageEvent<string>).data) as { date: string | null };
      invalidate(['public', 'availability']);
      invalidate(date ? ['public', 'slots', date] : ['public', 'slots']);
      invalidate(['public', 'manage']);
    });
    return () => source.close();
  }, []);

  useEffect(() => {
    if (!isStaff || typeof EventSource === 'undefined') return;
    const invalidate = invalidateRef.current!;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      setStaffStatus((s) => (s === 'live' ? s : 'connecting'));
      source = new EventSource(`${API_BASE}/staff/events`, { withCredentials: true });
      source.addEventListener('ready', () => {
        attempt = 0;
        setStaffStatus('live');
      });
      source.addEventListener('appointment.changed', () => invalidate(['appointments']));
      source.onerror = () => {
        if (!source || source.readyState !== EventSource.CLOSED) {
          // Zerwane połączenie – przeglądarka wznowi je sama.
          setStaffStatus('offline');
          return;
        }
        // Zamknięte przez serwer (np. 401 po wygaśnięciu access tokenu): odśwież sesję i połącz ponownie.
        setStaffStatus('offline');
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
  }, [isStaff]);

  return isStaff ? staffStatus : null;
}
