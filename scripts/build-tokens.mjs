#!/usr/bin/env node
/**
 * Generuje `apps/web/src/styles/_theme.generated.scss` z palety `tokens/sygnal.json`.
 *   node scripts/build-tokens.mjs           – zapisuje plik
 *   node scripts/build-tokens.mjs --check   – kod wyjścia 1, gdy plik jest nieaktualny (CI)
 *
 * Każdy token koloru staje się zmienną CSS `--color-<nazwa-kebab>` w dwóch mixinach
 * (`theme-light`, `theme-dark`), które `global.scss` nakłada na `:root` zależnie od motywu.
 * Dzięki temu kontrast sprawdzany przez check-contrast.mjs dotyczy dokładnie kolorów aplikacji.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'apps/web/src/styles/tokens/sygnal.json');
const TARGET = join(ROOT, 'apps/web/src/styles/_theme.generated.scss');

const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const tokens = JSON.parse(readFileSync(SOURCE, 'utf8'));
const keys = Object.keys(tokens.light);
const missing = keys.filter((k) => !(k in tokens.dark));
if (missing.length) throw new Error(`Motyw ciemny nie ma tokenów: ${missing.join(', ')}`);

const block = (theme) =>
  keys.map((k) => `  --color-${kebab(k)}: ${tokens[theme][k].toLowerCase()};`).join('\n');

const output = `// WYGENEROWANE – nie edytuj ręcznie. Źródło: tokens/sygnal.json („${tokens.name}”).
// Zmiana palety: edytuj JSON, potem \`pnpm tokens\` (kontrast: \`pnpm tokens:check\`).

@mixin theme-light {
  color-scheme: light;
${block('light')}
}

@mixin theme-dark {
  color-scheme: dark;
${block('dark')}
}
`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(TARGET, 'utf8');
  } catch {
    // brak pliku = nieaktualny
  }
  if (current.replace(/\r\n/g, '\n') !== output) {
    console.error('✖ _theme.generated.scss jest nieaktualny – uruchom `pnpm tokens`.');
    process.exitCode = 1;
  } else {
    console.log('✔ _theme.generated.scss zgodny z tokens/sygnal.json');
  }
} else {
  writeFileSync(TARGET, output);
  console.log(`Zapisano ${TARGET} (${keys.length} tokenów × 2 motywy).`);
}
