import { getDummyPasswordHash, hashPassword, verifyPassword } from './password.js';
import {
  CHECK_IN_CODE_ALPHABET,
  formatReferenceNumber,
  generateCheckInCode,
  generateToken,
  safeEqual,
  sha256,
} from './tokens.js';

describe('hasła (argon2id)', () => {
  it('hashuje argon2id z parametrami OWASP i weryfikuje poprawne hasło', async () => {
    const hash = await hashPassword('bardzo-tajne-haslo');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(hash, 'bardzo-tajne-haslo')).toBe(true);
    expect(await verifyPassword(hash, 'inne-haslo')).toBe(false);
  });

  it('ta sama wartość daje różne hashe (losowa sól)', async () => {
    expect(await hashPassword('x'.repeat(12))).not.toBe(await hashPassword('x'.repeat(12)));
  });

  it('uszkodzony hash to błędne hasło, a nie wyjątek', async () => {
    expect(await verifyPassword('nie-hash', 'cokolwiek')).toBe(false);
  });

  it('hash atrapa jest stały w obrębie procesu', async () => {
    expect(await getDummyPasswordHash()).toBe(await getDummyPasswordHash());
  });
});

describe('tokeny i kody', () => {
  it('token ma 256 bitów w base64url', () => {
    const token = generateToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(token);
  });

  it('sha256 i porównanie w stałym czasie', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });

  it('kod check-in: 8 znaków z alfabetu bez mylących znaków', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateCheckInCode();
      expect(code).toHaveLength(8);
      expect([...code].every((c) => CHECK_IN_CODE_ALPHABET.includes(c))).toBe(true);
    }
    expect(CHECK_IN_CODE_ALPHABET).not.toMatch(/[01ILO]/);
  });

  it('numer referencyjny w formacie YS-RRRR-NNNNNN', () => {
    expect(formatReferenceNumber(2026, 123)).toBe('YS-2026-000123');
  });
});
