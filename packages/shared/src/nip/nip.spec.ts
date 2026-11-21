import { describe, expect, it } from 'vitest';
import { computeNipCheckDigit, isValidNip, normalizeNip } from './nip.js';

describe('NIP', () => {
  it('akceptuje poprawny NIP także z separatorami i prefiksem PL', () => {
    expect(isValidNip('1234563218')).toBe(true);
    expect(isValidNip('123-456-32-18')).toBe(true);
    expect(isValidNip('PL 123 456 32 18')).toBe(true);
    expect(normalizeNip('PL123-456-32-18')).toBe('1234563218');
  });

  it('odrzuca błędną sumę kontrolną i zły format', () => {
    expect(isValidNip('1234563219')).toBe(false);
    expect(isValidNip('123456321')).toBe(false);
    expect(isValidNip('12345632AB')).toBe(false);
  });

  it('zwraca null, gdy dla 9 cyfr nie istnieje poprawna cyfra kontrolna (reszta 10)', () => {
    // 7·3 = 21 → 21 mod 11 = 10
    expect(computeNipCheckDigit('000000003')).toBeNull();
    expect(computeNipCheckDigit('123456321')).toBe(8);
  });
});
