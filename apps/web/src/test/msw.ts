import { setupServer } from 'msw/node';

/**
 * Atrapa API dla testów komponentów (MSW przechwytuje `fetch`). Każdy test rejestruje własne
 * odpowiedzi przez `server.use(...)`; nieobsłużone żądanie = błąd testu.
 */
export const server = setupServer();

export function clearCookies(): void {
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0];
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}
