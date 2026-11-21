import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Losowy token (domyślnie 32 B = 256 bitów) w base64url – do linków i refresh tokenów. */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/**
 * SHA-256 tokenu (hex). Tokeny mają 256 bitów entropii, więc szybki hash wystarcza –
 * argon2 jest potrzebny dla haseł (niska entropia), nie dla losowych tokenów.
 */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Porównanie w stałym czasie (ochrona przed atakami czasowymi). */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** Alfabet kodu check-in bez znaków mylących się przy przepisywaniu (0/O, 1/I/L). */
export const CHECK_IN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CHECK_IN_CODE_LENGTH = 8;

/** Kod do QR i ręcznego wpisania na bramie – losowy, bez danych osobowych (31^8 ≈ 8,5·10^11). */
export function generateCheckInCode(): string {
  let code = '';
  for (let i = 0; i < CHECK_IN_CODE_LENGTH; i++) {
    code += CHECK_IN_CODE_ALPHABET[randomInt(CHECK_IN_CODE_ALPHABET.length)];
  }
  return code;
}

/** Numer referencyjny awizacji, np. `YS-2026-000123`. */
export function formatReferenceNumber(year: number, sequence: number): string {
  return `YS-${year}-${String(sequence).padStart(6, '0')}`;
}
