/**
 * NIP (numer identyfikacji podatkowej): 10 cyfr, ostatnia to suma kontrolna
 * (wagi 6,5,7,2,3,4,5,6,7; suma mod 11; wynik 10 oznacza numer niepoprawny).
 */

const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7] as const;

/** Usuwa separatory (`123-456-32-18` → `1234563218`) i prefiks kraju `PL`. */
export function normalizeNip(raw: string): string {
  return raw.replace(/^PL/i, '').replace(/[\s-]/g, '');
}

/** Cyfra kontrolna dla 9 pierwszych cyfr albo `null`, gdy takiej kombinacji nie da się domknąć. */
export function computeNipCheckDigit(firstNine: string): number | null {
  if (!/^\d{9}$/.test(firstNine)) throw new Error('Oczekiwano 9 cyfr');
  const sum = NIP_WEIGHTS.reduce((acc, weight, i) => acc + weight * Number(firstNine[i]), 0);
  const digit = sum % 11;
  return digit === 10 ? null : digit;
}

export function isValidNip(raw: string): boolean {
  const nip = normalizeNip(raw);
  if (!/^\d{10}$/.test(nip)) return false;
  return computeNipCheckDigit(nip.slice(0, 9)) === Number(nip[9]);
}
