#!/usr/bin/env node
/**
 * Weryfikacja kontrastu WCAG 2.2 dla palet design systemu (oba motywy).
 *   node scripts/check-contrast.mjs [plik-tokenów.json] [--md]
 *
 * Progi: tekst ≥ 4.5:1 (AA, 1.4.3), elementy nietekstowe – obramowania pól, wypełnienia
 * i ikony statusów, pierścień focusu – ≥ 3:1 (AA, 1.4.11). Kod wyjścia 1 przy jakimkolwiek błędzie.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file =
  process.argv.find((a) => a.endsWith('.json')) ?? join(ROOT, 'docs/design/kierunki.tokens.json');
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

/** [pierwszy plan, tło, minimalny kontrast, opis] */
const PAIRS = [
  ['text', 'bg', 4.5, 'tekst / tło'],
  ['text', 'surface', 4.5, 'tekst / karta'],
  ['text', 'surface2', 4.5, 'tekst / tło drugiego planu'],
  ['muted', 'bg', 4.5, 'tekst pomocniczy / tło'],
  ['muted', 'surface', 4.5, 'tekst pomocniczy / karta'],
  ['onPrimary', 'primary', 4.5, 'tekst na przycisku głównym'],
  ['link', 'bg', 4.5, 'link / tło'],
  ['link', 'surface', 4.5, 'link / karta'],
  ['freeText', 'freeBg', 4.5, 'etykieta „wolne”'],
  ['limitedText', 'limitedBg', 4.5, 'etykieta „ograniczone”'],
  ['fullText', 'fullBg', 4.5, 'etykieta „pełne”'],
  ['closedText', 'closedBg', 4.5, 'etykieta „zamknięte”'],
  ['border', 'surface', 3, 'obramowanie pola / karta'],
  ['border', 'bg', 3, 'obramowanie pola / tło'],
  ['focus', 'bg', 3, 'pierścień focusu / tło'],
  ['focus', 'surface', 3, 'pierścień focusu / karta'],
  ['freeSolid', 'surface', 3, 'wypełnienie/ikona „wolne”'],
  ['limitedSolid', 'surface', 3, 'wypełnienie/ikona „ograniczone”'],
  ['fullSolid', 'surface', 3, 'wypełnienie/ikona „pełne”'],
  ['closedSolid', 'surface', 3, 'wypełnienie/ikona „zamknięte”'],
];

const { directions } = JSON.parse(readFileSync(file, 'utf8'));
let failures = 0;
const rows = [];

for (const [id, dir] of Object.entries(directions)) {
  for (const theme of ['light', 'dark']) {
    const t = dir[theme];
    for (const [fg, bg, min, label] of PAIRS) {
      if (!t[fg] || !t[bg]) throw new Error(`${id}.${theme}: brak tokenu ${t[fg] ? bg : fg}`);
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
    `\n${rows.length} par sprawdzonych, ${failures} poniżej progu. ` +
      `Najmniejszy zapas: ${min.dir} [${min.theme}] ${min.label} = ${min.ratio.toFixed(2)} (min ${min.min}).`,
  );
}
process.exitCode = failures ? 1 : 0;
