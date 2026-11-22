#!/usr/bin/env node
/**
 * Weryfikacja kontrastu WCAG 2.2 dla palet design systemu (oba motywy).
 *   node scripts/check-contrast.mjs [plik-tokenów.json] [--md]
 *
 * Domyślnie sprawdza paletę aplikacji (apps/web/src/styles/tokens/sygnal.json).
 * Obsługuje też plik propozycji z E0B (docs/design/kierunki.tokens.json, wiele kierunków,
 * starsze nazwy tonów: free/limited/full/closed).
 *
 * Progi: tekst ≥ 4.5:1 (AA, 1.4.3), elementy nietekstowe – obramowania pól, wypełnienia
 * i ikony statusów, pierścień focusu – ≥ 3:1 (AA, 1.4.11). Kod wyjścia 1 przy jakimkolwiek błędzie.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file =
  process.argv.find((a) => a.endsWith('.json')) ??
  join(ROOT, 'apps/web/src/styles/tokens/sygnal.json');
const asMarkdown = process.argv.includes('--md');

/** Względna luminancja sRGB (WCAG). */
function luminance(hex) {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Starsze nazwy tonów z propozycji E0B → nazwy w palecie aplikacji. */
const LEGACY_ALIASES = { free: 'success', limited: 'warning', full: 'danger', closed: 'neutral' };

function normalize(theme) {
  const out = { ...theme };
  for (const [key, value] of Object.entries(theme)) {
    for (const [legacy, tone] of Object.entries(LEGACY_ALIASES)) {
      if (key.startsWith(legacy)) out[tone + key.slice(legacy.length)] = value;
    }
  }
  return out;
}

/** [pierwszy plan, tło, minimalny kontrast, opis, opcjonalna (brak w propozycjach E0B)] */
const PAIRS = [
  ['text', 'bg', 4.5, 'tekst / tło'],
  ['text', 'surface', 4.5, 'tekst / karta'],
  ['text', 'surface2', 4.5, 'tekst / tło drugiego planu'],
  ['muted', 'bg', 4.5, 'tekst pomocniczy / tło'],
  ['muted', 'surface', 4.5, 'tekst pomocniczy / karta'],
  ['muted', 'surface2', 4.5, 'tekst pomocniczy / tło drugiego planu', true],
  ['onPrimary', 'primary', 4.5, 'tekst na przycisku głównym'],
  ['onPrimary', 'primaryStrong', 4.5, 'tekst na przycisku głównym (hover)', true],
  ['onDanger', 'dangerSolid', 4.5, 'tekst na przycisku niebezpiecznym', true],
  ['link', 'bg', 4.5, 'link / tło'],
  ['link', 'surface', 4.5, 'link / karta'],
  ['dangerText', 'surface', 4.5, 'komunikat błędu / karta'],
  ['dangerText', 'bg', 4.5, 'komunikat błędu / tło'],
  ['successText', 'successBg', 4.5, 'etykieta „wolne” / sukces'],
  ['warningText', 'warningBg', 4.5, 'etykieta „ograniczone” / ostrzeżenie'],
  ['dangerText', 'dangerBg', 4.5, 'etykieta „pełne” / błąd'],
  ['neutralText', 'neutralBg', 4.5, 'etykieta „zamknięte” / neutralna'],
  ['infoText', 'infoBg', 4.5, 'etykieta informacyjna', true],
  ['inactiveText', 'inactiveBg', 4.5, 'etykieta „anulowana”', true],
  ['inactiveText', 'surface', 4.5, 'tekst „anulowana” / karta', true],
  ['border', 'surface', 3, 'obramowanie pola / karta'],
  ['border', 'bg', 3, 'obramowanie pola / tło'],
  ['focus', 'bg', 3, 'pierścień focusu / tło'],
  ['focus', 'surface', 3, 'pierścień focusu / karta'],
  ['successSolid', 'surface', 3, 'wypełnienie/ikona „wolne”'],
  ['warningSolid', 'surface', 3, 'wypełnienie/ikona „ograniczone”'],
  ['dangerSolid', 'surface', 3, 'wypełnienie/ikona „pełne”'],
  ['neutralSolid', 'surface', 3, 'wypełnienie/ikona „zamknięte”'],
  ['infoSolid', 'surface', 3, 'wypełnienie/ikona informacyjna', true],
  ['inactiveSolid', 'surface', 3, 'wypełnienie/ikona „anulowana”', true],
  ['inactiveSolid', 'inactiveBg', 3, 'pasek zdarzenia „anulowana” / tło etykiety', true],
  ['text', 'todayBg', 4.5, 'tekst w dniu dzisiejszym (kalendarz)', true],
  ['chart1', 'surface', 3, 'wykres: seria 1 / karta', true],
  ['chart2', 'surface', 3, 'wykres: seria 2 / karta', true],
  ['chartSeq', 'surface', 3, 'wykres: najwyższy poziom skali / karta', true],
  ['chartGood', 'surface', 3, 'wykres: „na czas” / karta', true],
  ['chartCritical', 'surface', 3, 'wykres: „nie przyjechał” / karta', true],
];

const json = JSON.parse(readFileSync(file, 'utf8'));
const directions = json.directions ?? { app: json };
let failures = 0;
const rows = [];

for (const [id, dir] of Object.entries(directions)) {
  for (const theme of ['light', 'dark']) {
    const t = normalize(dir[theme]);
    for (const [fg, bg, min, label, optional] of PAIRS) {
      if (!t[fg] || !t[bg]) {
        // Pary opcjonalne dotyczą tokenów dodanych po E0B – w pliku propozycji ich nie ma.
        if (optional && json.directions) continue;
        throw new Error(`${id}.${theme}: brak tokenu ${t[fg] ? bg : fg}`);
      }
      const ratio = contrast(t[fg], t[bg]);
      const pass = ratio >= min;
      if (!pass) failures++;
      rows.push({ dir: dir.name, theme, label, fg: t[fg], bg: t[bg], ratio, min, pass });
    }
  }
}

if (asMarkdown) {
  for (const dirName of [...new Set(rows.map((r) => r.dir))]) {
    console.log(`\n#### ${dirName}\n`);
    console.log('| Para | Jasny | Ciemny | Próg |');
    console.log('|---|---|---|---|');
    const mine = rows.filter((r) => r.dir === dirName);
    for (const label of [...new Set(mine.map((r) => r.label))]) {
      const l = mine.find((r) => r.label === label && r.theme === 'light');
      const d = mine.find((r) => r.label === label && r.theme === 'dark');
      const fmt = (r) => `${r.ratio.toFixed(2)}${r.pass ? '' : ' ✖'}`;
      console.log(`| ${label} | ${fmt(l)} | ${fmt(d)} | ${l.min}:1 |`);
    }
  }
} else {
  for (const r of rows.filter((x) => !x.pass)) {
    console.log(
      `✖ ${r.dir} [${r.theme}] ${r.label}: ${r.fg} na ${r.bg} = ${r.ratio.toFixed(2)} (min ${r.min})`,
    );
  }
  const min = rows.reduce((m, r) => (r.ratio / r.min < m.ratio / m.min ? r : m));
  console.log(
    `${rows.length} par sprawdzonych, ${failures} poniżej progu. ` +
      `Najmniejszy zapas: ${min.dir} [${min.theme}] ${min.label} = ${min.ratio.toFixed(2)} (min ${min.min}).`,
  );
}
process.exitCode = failures ? 1 : 0;
