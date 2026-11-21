/**
 * Minimalny generator iCalendar (RFC 5545) dla jednej awizacji – załącznik do maili i plik
 * „Dodaj do kalendarza”. Własna implementacja zamiast biblioteki: potrzebny jest jeden typ
 * wydarzenia (VEVENT), a reguły formatu (CRLF, escaping, zawijanie linii) to kilkadziesiąt linii.
 */

export interface IcsEvent {
  /** Stały identyfikator – kolejne wersje (zmiana terminu, anulowanie) aktualizują to samo wydarzenie. */
  uid: string;
  /** Rośnie przy każdej zmianie; kalendarz zastępuje starszą wersję nowszą. */
  sequence: number;
  start: Date;
  end: Date;
  /** Moment wygenerowania (DTSTAMP). */
  stamp: Date;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
  cancelled?: boolean;
}

/** `20261202T053000Z` – czas UTC (kalendarz sam pokaże go w strefie użytkownika). */
function formatUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** Escaping tekstu wg RFC 5545 §3.3.11: `\`, `;`, `,` i znaki nowej linii. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Zawijanie linii dłuższych niż 75 oktetów (RFC 5545 §3.1): kontynuacja zaczyna się spacją.
 * Liczymy bajty UTF-8 i nie tniemy znaku wielobajtowego (polskie litery).
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char, 'utf8');
    const limit = parts.length === 0 ? 75 : 74; // linia kontynuacji ma spację na początku
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function buildIcs(event: IcsEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YardSlot//Awizacje//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${formatUtc(event.stamp)}`,
    `DTSTART:${formatUtc(event.start)}`,
    `DTEND:${formatUtc(event.end)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
    ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    // Przypomnienie w kalendarzu telefonu godzinę przed przyjazdem (anulowane – bez alarmu).
    ...(event.cancelled
      ? []
      : [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          'TRIGGER:-PT1H',
          `DESCRIPTION:${escapeIcsText(event.summary)}`,
          'END:VALARM',
        ]),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
