import { csvCell, toCsv } from './csv.js';

describe('csv', () => {
  it('cytuje separator, cudzysłów i nową linię', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('powiedział "tak"')).toBe('"powiedział ""tak"""');
    expect(csvCell('linia 1\nlinia 2')).toBe('"linia 1\nlinia 2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3)).toBe('3');
  });

  it('neutralizuje formuły (CSV injection)', () => {
    expect(csvCell('=HYPERLINK("http://example.com")')).toBe(
      `"'=HYPERLINK(""http://example.com"")"`,
    );
    expect(csvCell('+48 600 000 000')).toBe("'+48 600 000 000");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell(-5)).toBe('-5'); // liczba z API to nie formuła
  });

  it('BOM, średnik i CRLF', () => {
    const csv = toCsv(['Numer', 'Firma'], [['YS-1', 'Żółta; Sp. z o.o.']]);
    expect(csv).toBe(`${String.fromCharCode(0xfeff)}Numer;Firma\r\nYS-1;"Żółta; Sp. z o.o."\r\n`);
  });
});
