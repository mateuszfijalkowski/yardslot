/**
 * Walidacja numeru VIN wg ISO 3779.
 *
 * - Format (twardy błąd): 17 znaków, cyfry i wielkie litery bez I, O, Q.
 * - Cyfra kontrolna (pozycja 9, algorytm z normy północnoamerykańskiej 49 CFR 565):
 *   w UE nie jest obowiązkowa, więc jej niezgodność to tylko **ostrzeżenie**.
 */

export const VIN_LENGTH = 17;
export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

// prettier-ignore
const TRANSLITERATION: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2] as const;

export type VinError = 'empty' | 'length' | 'characters';

export interface VinCheck {
  /** Wartość po normalizacji (bez białych znaków, wielkie litery). */
  normalized: string;
  /** `null` = format poprawny. */
  error: VinError | null;
  /** Ostrzeżenie: cyfra kontrolna niezgodna (tylko dla poprawnego formatu). */
  checkDigitMismatch: boolean;
}

/** Usuwa białe znaki i zamienia na wielkie litery (VIN-y bywają wklejane ze spacjami). */
export function normalizeVin(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

/** Oblicza oczekiwaną cyfrę kontrolną (0–9 lub `X`) dla 17-znakowego VIN-u o poprawnym formacie. */
export function computeVinCheckDigit(vin: string): string {
  let sum = 0;
  for (let i = 0; i < VIN_LENGTH; i++) {
    const char = vin.charAt(i);
    const value = /\d/.test(char) ? Number(char) : TRANSLITERATION[char];
    if (value === undefined) throw new Error(`Niedozwolony znak VIN: ${char}`);
    sum += value * WEIGHTS[i]!;
  }
  const remainder = sum % 11;
  return remainder === 10 ? 'X' : String(remainder);
}

export function checkVin(raw: string): VinCheck {
  const normalized = normalizeVin(raw);
  if (normalized.length === 0) return { normalized, error: 'empty', checkDigitMismatch: false };
  if (normalized.length !== VIN_LENGTH) {
    return { normalized, error: 'length', checkDigitMismatch: false };
  }
  if (!VIN_PATTERN.test(normalized)) {
    return { normalized, error: 'characters', checkDigitMismatch: false };
  }
  const checkDigitMismatch = computeVinCheckDigit(normalized) !== normalized.charAt(8);
  return { normalized, error: null, checkDigitMismatch };
}

export interface VinListItem extends VinCheck {
  /** Pozycja w liście (od 0). */
  index: number;
  /** Ten sam VIN wystąpił wcześniej na liście. */
  duplicate: boolean;
}

/**
 * Analiza listy VIN-ów (np. wklejonej po jednym w linii): format, cyfra kontrolna, duplikaty.
 * Używane w formularzu (podświetlenie błędów) i na serwerze.
 */
export function analyzeVinList(vins: readonly string[]): VinListItem[] {
  const seen = new Set<string>();
  return vins.map((raw, index) => {
    const check = checkVin(raw);
    const duplicate = check.error === null && seen.has(check.normalized);
    if (check.error === null) seen.add(check.normalized);
    return { ...check, index, duplicate };
  });
}

/** Dzieli tekst na VIN-y: po jednym w linii (dopuszczalne też przecinki i średniki). Puste linie pomija. */
export function splitVinText(text: string): string[] {
  return text
    .split(/[\n\r,;]+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
