/**
 * CSV dla polskiego Excela: separator `;`, BOM UTF-8 (polskie znaki), końce linii CRLF.
 * Ochrona przed wstrzykiwaniem formuł (CSV injection, OWASP): komórka zaczynająca się od
 * `= + - @` albo tabulatora/CR dostaje prefiks `'`, więc arkusz traktuje ją jako tekst.
 */

/** Znacznik kolejności bajtów UTF-8 – Excel rozpoznaje po nim kodowanie (polskie znaki). */
const BOM = String.fromCharCode(0xfeff);

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [header, ...rows].map((row) =>
    row.map((cell) => csvCell(cell as string | number | boolean | null)).join(';'),
  );
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
