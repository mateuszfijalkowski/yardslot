import { useEffect, useState } from 'react';

/** „Teraz” (ms) odświeżane co `intervalMs` – np. oznaczenia spóźnień i termin zmian bez przeładowania. */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
