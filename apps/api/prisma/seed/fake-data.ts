/**
 * Generatory danych fikcyjnych dla seeda (żadnych danych realnych firm i osób).
 * - firmy i ubezpieczyciele: nazwy wymyślone, jednoznacznie fikcyjne („Przykładowy”, „Testowa”…),
 * - e-maile wyłącznie w domenach `example.com` / `*.test`,
 * - NIP losowy z poprawną sumą kontrolną, VIN losowy w poprawnym formacie,
 * - osoby z Faker (locale `pl`), deterministycznie (stałe ziarno).
 */
import { fakerPL as faker } from '@faker-js/faker';
import { computeNipCheckDigit, computeVinCheckDigit } from '@yardslot/shared';
import { CHECK_IN_CODE_ALPHABET, CHECK_IN_CODE_LENGTH } from '../../src/common/security/tokens.js';

export { faker };

export const SEED = 20_261_121;

export const FICTIONAL_COMPANIES = [
  'Przykładowy Transport Sp. z o.o.',
  'Fikcyjne Lawety S.A.',
  'Testowa Spedycja Sp. j.',
  'Demo Auto-Przewóz Sp. z o.o.',
  'Lawety Zmyślone s.c.',
  'Transport Próbny Sp. z o.o.',
  'AutoHol Wymyślony Sp. k.',
  'Przewozy Testowe Sp. z o.o.',
] as const;

/** Nazwy firm dla gości (bez konta) – też wymyślone. */
export const FICTIONAL_GUEST_COMPANIES = [
  'Laweta Testowa – Jan Przykładowy',
  'Przewóz Aut Demo',
  'Fikcyjny Transport Samochodów',
  'Usługi Lawetowe Próbne',
  'Auto-Trans Zmyślony',
  'Holowanie Testowe 24h',
] as const;

export const FICTIONAL_INSURERS = [
  'Przykładowe Ubezpieczenia TU S.A.',
  'Fikcyjne Towarzystwo Ubezpieczeń',
  'Testowa Asekuracja TU',
] as const;

const VIN_CHARS = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
const PLATE_LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const DIGITS = '0123456789';

/** VIN: 17 znaków bez I/O/Q, poprawna cyfra kontrolna; `badCheckDigit` → celowo błędna (ostrzeżenie). */
export function fakeVin(badCheckDigit = false): string {
  const chars = faker.string.fromCharacters(VIN_CHARS, 17).split('');
  chars[8] = '0';
  const correct = computeVinCheckDigit(chars.join(''));
  chars[8] = badCheckDigit ? (correct === '1' ? '2' : '1') : correct;
  return chars.join('');
}

/** NIP: 10 cyfr z poprawną sumą kontrolną (losujemy, aż reszta ≠ 10). */
export function fakeNip(): string {
  for (;;) {
    const firstNine = faker.string.fromCharacters(DIGITS, 9);
    if (firstNine.startsWith('0')) continue;
    const check = computeNipCheckDigit(firstNine);
    if (check !== null) return `${firstNine}${check}`;
  }
}

/** Numer rejestracyjny w polskim układzie (2–3 litery wyróżnika + 4–5 znaków), bez spacji. */
export function fakePlate(): string {
  const prefix = faker.string.fromCharacters(PLATE_LETTERS, faker.number.int({ min: 2, max: 3 }));
  const suffix =
    faker.string.fromCharacters(DIGITS, faker.number.int({ min: 3, max: 4 })) +
    faker.string.fromCharacters(PLATE_LETTERS, 1);
  return prefix + suffix;
}

export function fakePhone(): string {
  return `+48 ${faker.string.fromCharacters('5678', 1)}${faker.string.fromCharacters(DIGITS, 2)} ${faker.string.fromCharacters(DIGITS, 3)} ${faker.string.fromCharacters(DIGITS, 3)}`;
}

export function fakeCheckInCode(): string {
  return faker.string.fromCharacters(CHECK_IN_CODE_ALPHABET, CHECK_IN_CODE_LENGTH);
}

export function fakeDocumentNumber(type: 'DELIVERY' | 'PICKUP', year: number): string {
  const prefix = type === 'DELIVERY' ? 'WZ' : 'ZO';
  return `${prefix}/${year}/${faker.string.fromCharacters(DIGITS, 5)}`;
}

/** Transliteracja do adresu e-mail: „Łucja Żółć” → „lucja.zolc”. */
export function emailLocalPart(firstName: string, lastName: string): string {
  const map: Record<string, string> = { ł: 'l', Ł: 'l' };
  return `${firstName}.${lastName}`
    .replace(/[łŁ]/g, (c) => map[c] ?? c)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z.]/g, '');
}
