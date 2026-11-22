// Kontrola polityki CSP na obrazie produkcyjnym frontu (nginx, profil `full`):
//   docker compose --profile full up -d --build
//   pnpm --filter @yardslot/e2e csp:check
// Loguje się kontami demo (hasło: SEED_DEMO_PASSWORD z .env), przechodzi po głównych widokach
// i zbiera zdarzenia `securitypolicyviolation`. Kod wyjścia 1 = naruszenia albo brak nagłówka.
/* global document, window -- kod w addInitScript wykonuje się w przeglądarce */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.env.CSP_BASE_URL ?? 'http://localhost:8080';
const password =
  process.env.SEED_DEMO_PASSWORD ??
  /^SEED_DEMO_PASSWORD=(.*)$/m
    .exec(readFileSync(new URL('../../.env', import.meta.url), 'utf8'))?.[1]
    ?.replace(/^"|"$/g, '');

const SESSIONS = [
  ['przewoznik1@example.com', ['/rezerwacja', '/rezerwacja/formularz', '/przewoznik']],
  ['dyspozytor@yardslot.test', ['/panel', '/panel/statystyki', '/panel/awizacje', '/brama']],
  ['admin@yardslot.test', ['/admin', '/admin/przewoznicy', '/admin/plac', '/admin/audyt']],
];

const browser = await chromium.launch();
const violations = [];
let header = null;

for (const [email, paths] of SESSIONS) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.exposeFunction('reportCsp', (v) => violations.push(`${email} ${v}`));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      window.reportCsp(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`),
    );
  });
  const res = await page.goto(`${base}/logowanie`);
  header ??= await res.headerValue('content-security-policy');
  await page.getByLabel(/^E-mail/).fill(email);
  await page.getByLabel(/^Hasło/).fill(password ?? '');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/logowanie'));
  for (const path of paths) {
    await page.goto(`${base}${path}`);
    await page.waitForLoadState('networkidle');
  }
  await ctx.close();
}
await browser.close();

console.log(`CSP: ${header ?? 'BRAK NAGŁÓWKA'}`);
console.log(violations.length ? violations.join('\n') : 'Naruszenia CSP: brak.');
process.exit(header && violations.length === 0 ? 0 : 1);
