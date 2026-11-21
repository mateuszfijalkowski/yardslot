import { hash, verify } from '@node-rs/argon2';

/**
 * Hashowanie haseł: argon2id (domyślny algorytm biblioteki) z parametrami minimalnymi wg
 * OWASP Password Storage Cheat Sheet: m = 19 MiB, t = 2, p = 1. Sól 16 B generuje biblioteka,
 * wynik w formacie PHC (`$argon2id$v=19$m=19456,t=2,p=1$…`) zawiera parametry i sól.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // Uszkodzony / nieobsługiwany hash traktujemy jak błędne hasło (bez wycieku szczegółów).
    return false;
  }
}

/**
 * Hash „atrapa” do weryfikacji, gdy użytkownik nie istnieje – czas odpowiedzi logowania
 * nie zdradza, czy konto o danym e-mailu istnieje (ochrona przed enumeracją kont).
 */
let dummyHash: Promise<string> | undefined;
export function getDummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword('dummy-password-for-timing-equalization');
  return dummyHash;
}
