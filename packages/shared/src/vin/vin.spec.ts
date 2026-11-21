import { describe, expect, it } from 'vitest';
import {
  analyzeVinList,
  checkVin,
  computeVinCheckDigit,
  normalizeVin,
  splitVinText,
} from './vin.js';

describe('VIN (ISO 3779)', () => {
  it.each([
    ['1M8GDM9AXKP042788', 'X'],
    ['1HGCM82633A004352', '3'],
    ['11111111111111111', '1'],
  ])('oblicza cyfrę kontrolną %s → %s', (vin, digit) => {
    expect(computeVinCheckDigit(vin)).toBe(digit);
  });

  it('akceptuje poprawny VIN i normalizuje spacje oraz wielkość liter', () => {
    expect(normalizeVin(' 1m8gdm9axkp 042788\t')).toBe('1M8GDM9AXKP042788');
    expect(checkVin(' 1m8gdm9axkp 042788')).toEqual({
      normalized: '1M8GDM9AXKP042788',
      error: null,
      checkDigitMismatch: false,
    });
  });

  it('niezgodna cyfra kontrolna to tylko ostrzeżenie (w UE nieobowiązkowa)', () => {
    const result = checkVin('WVWZZZ1KZAW000001');
    expect(result.error).toBeNull();
    expect(result.checkDigitMismatch).toBe(true);
  });

  it.each([
    ['', 'empty'],
    ['1M8GDM9AXKP04278', 'length'],
    ['1M8GDM9AXKP0427888', 'length'],
    ['1M8GDM9AXKP04278I', 'characters'],
    ['1M8GDM9AXKP04278O', 'characters'],
    ['1M8GDM9AXKP04278Q', 'characters'],
    ['1M8GDM9AXKP04278-', 'characters'],
  ])('odrzuca %j (%s)', (vin, error) => {
    expect(checkVin(vin).error).toBe(error);
  });

  it('wykrywa duplikaty na liście (po normalizacji)', () => {
    const result = analyzeVinList(['1M8GDM9AXKP042788', 'zle', '1m8gdm9axkp042788']);
    expect(result.map((r) => [r.error, r.duplicate])).toEqual([
      [null, false],
      ['length', false],
      [null, true],
    ]);
  });

  it('dzieli wklejony tekst po liniach, przecinkach i średnikach', () => {
    expect(splitVinText('A\r\n\nB, C;D\n  ')).toEqual(['A', 'B', 'C', 'D']);
  });
});
