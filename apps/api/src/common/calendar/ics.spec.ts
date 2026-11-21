import { buildIcs, escapeIcsText, foldLine } from './ics.js';

const base = {
  uid: '0193c0de-0000-7000-8000-000000000001@yardslot',
  sequence: 2,
  start: new Date('2026-12-02T05:30:00.000Z'),
  end: new Date('2026-12-02T06:15:00.000Z'),
  stamp: new Date('2026-11-21T10:00:00.000Z'),
  summary: 'Awizacja YS-2026-000123 – dostawa, 3 auta',
};

describe('ics', () => {
  it('buduje VEVENT z czasem UTC, SEQUENCE i liniami zakończonymi CRLF', () => {
    const ics = buildIcs({ ...base, location: 'ul. Przykładowa 1, Testowo' });
    expect(ics).toContain('\r\nDTSTART:20261202T053000Z\r\n');
    expect(ics).toContain('\r\nDTEND:20261202T061500Z\r\n');
    expect(ics).toContain('\r\nSEQUENCE:2\r\n');
    expect(ics).toContain('\r\nSTATUS:CONFIRMED\r\n');
    expect(ics).toContain('LOCATION:ul. Przykładowa 1\\, Testowo');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('anulowana awizacja: STATUS:CANCELLED, bez alarmu', () => {
    const ics = buildIcs({ ...base, cancelled: true });
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).not.toContain('VALARM');
  });

  it('escaping znaków specjalnych tekstu', () => {
    expect(escapeIcsText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
  });

  it('zawija linie po 75 bajtach, nie tnąc polskich znaków', () => {
    const line = `DESCRIPTION:${'żółć '.repeat(30)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });
});
