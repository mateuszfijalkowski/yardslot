import {
  type Browser,
  type BrowserContextOptions,
  devices,
  expect,
  type Page,
  request,
  test,
} from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEMO_PASSWORD, E2E_API_PORT, E2E_WEB_PORT, MAILPIT_URL } from '../e2e-env.js';

/**
 * Zrzuty ekranu aplikacji – `pnpm screenshots` → `docs/screenshots/{frontend,backend}`.
 * Dane z seeda (fikcyjne, daty względem dziś). Widok bramy pokazuje dzisiejsze awizacje – w dzień
 * wolny placu (niedziela) jest pusty, więc najlepiej uruchamiać w dzień roboczy.
 */
const WEB = `http://localhost:${E2E_WEB_PORT}`;
const API = `http://localhost:${E2E_API_PORT}/api/v1`;
const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
mkdirSync(`${OUT}frontend`, { recursive: true });
mkdirSync(`${OUT}backend`, { recursive: true });

const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const TABLET = devices['iPad (gen 11)'];
const PHONE = devices['Pixel 7'];

type Scheme = 'light' | 'dark';

async function open(
  browser: Browser,
  device: BrowserContextOptions,
  scheme: Scheme = 'light',
  email?: string,
): Promise<Page> {
  const ctx = await browser.newContext({
    ...device,
    colorScheme: scheme,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
  });
  const page = await ctx.newPage();
  if (email) {
    await page.goto(`${WEB}/logowanie`);
    await page.getByLabel(/^E-mail/).fill(email);
    await page.getByLabel(/^Hasło/).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/logowanie'));
  }
  return page;
}

/**
 * Zrzut po ustabilizowaniu strony (sieć, animacje, fonty). Powiadomienia (toasty) ukryte – nie
 * zasłaniają treści; `fullPage` tylko dla stron bez przyklejonego nagłówka w środku przewijania.
 */
async function shot(page: Page, name: string, options: { fullPage?: boolean } = {}) {
  await page.addStyleTag({
    content: '[role="region"][aria-label="Powiadomienia"] > * { visibility: hidden !important; }',
  });
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: options.fullPage ?? false });
}

async function goto(page: Page, path: string) {
  await page.goto(`${WEB}${path}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
}

/** Przełącznik widoku kalendarza (ukryte pole radio – klik w etykietę). */
async function calendarView(page: Page, name: string) {
  const group = page.getByRole('group', { name: 'Widok kalendarza' });
  await group.locator('label', { has: page.getByRole('radio', { name, exact: true }) }).click();
}

test.describe.configure({ mode: 'serial' });

test('logowanie i design system', async ({ browser }) => {
  const desktop = await open(browser, DESKTOP);
  await goto(desktop, '/logowanie');
  await shot(desktop, 'frontend/logowanie-desktop');
  await goto(desktop, '/dev/ui');
  await shot(desktop, 'frontend/design-system-jasny');
  const dark = await open(browser, DESKTOP, 'dark');
  await goto(dark, '/dev/ui');
  await shot(dark, 'frontend/design-system-ciemny');
  const phone = await open(browser, PHONE, 'dark');
  await goto(phone, '/logowanie');
  await shot(phone, 'frontend/logowanie-telefon-ciemny');
});

test('przewoźnik: kalendarz, rezerwacja, konflikt, potwierdzenie, panel', async ({ browser }) => {
  const page = await open(browser, DESKTOP, 'light', 'przewoznik1@example.com');
  await goto(page, '/rezerwacja?auta=2');
  const slots = page.getByRole('button', { name: /Rezerwuj start o/ });
  await expect(slots.first()).toBeVisible({ timeout: 20_000 });
  await shot(page, 'frontend/rezerwacja-kalendarz-miesiac');
  await calendarView(page, 'Tydzień');
  await shot(page, 'frontend/rezerwacja-kalendarz-tydzien');
  await calendarView(page, 'Miesiąc');

  // Formularz – 5 kroków.
  await slots.nth(6).click();
  await expect(page).toHaveURL(/\/rezerwacja\/formularz\?/);
  await shot(page, 'frontend/rezerwacja-krok-1-termin');
  const startAt = new URL(page.url()).searchParams.get('start')!;
  const next = async (heading: RegExp) => {
    await page.getByRole('button', { name: 'Dalej' }).click();
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
  };
  await next(/Laweta i kierowca/);
  await page.getByLabel('Zapisana laweta').selectOption({ index: 1 });
  await page.getByLabel('Zapisany kierowca').selectOption({ index: 1 });
  await shot(page, 'frontend/rezerwacja-krok-2-laweta');
  await next(/Dokument i VIN/);
  await page.getByLabel(/^Numer dokumentu/).fill('WZ/2026/04711');
  await page.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788\nZLY-VIN-123');
  await shot(page, 'frontend/rezerwacja-krok-3-vin-bledy');
  await page.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788');
  await next(/Kontakt i uwagi/);
  await page.getByLabel(/^Uwagi dla placu/).fill('Wjazd od strony bramy B (dane fikcyjne).');
  await shot(page, 'frontend/rezerwacja-krok-4-kontakt');
  await next(/Podsumowanie/);
  await shot(page, 'frontend/rezerwacja-krok-5-podsumowanie');

  // Konflikt: inni przewoźnicy zajmują ten termin, zanim wyślemy formularz (409 + propozycje).
  for (const email of [
    'przewoznik2@example.com',
    'przewoznik3@example.com',
    'przewoznik4@example.com',
  ]) {
    const api = await request.newContext();
    await api.post(`${API}/auth/login`, { data: { email, password: DEMO_PASSWORD } });
    const csrf = (await api.storageState()).cookies.find((c) => c.name === 'ys_csrf')?.value ?? '';
    for (let i = 0; i < 3; i++) {
      await api.post(`${API}/carrier/appointments`, {
        headers: { 'X-CSRF-Token': csrf },
        data: {
          type: 'DELIVERY',
          startAt,
          vehicleCount: 2,
          documentNumber: 'WZ/KONFLIKT',
          truckPlate: 'GD1234K',
        },
      });
    }
    await api.dispose();
  }
  await page.getByRole('button', { name: 'Zarezerwuj' }).click();
  await expect(page.getByText('Wybierz jeden z najbliższych wolnych terminów:')).toBeVisible();
  await page.getByRole('alert').first().scrollIntoViewIfNeeded();
  await shot(page, 'frontend/rezerwacja-konflikt-409');
  await page.getByRole('alert').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Zarezerwuj' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Awizacja potwierdzona' }),
  ).toBeVisible();
  await shot(page, 'frontend/potwierdzenie-desktop');

  // Panel przewoźnika.
  await page.getByRole('link', { name: /Szczegóły w panelu/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'frontend/przewoznik-szuflada');
  await goto(page, '/przewoznik');
  await shot(page, 'frontend/przewoznik-awizacje');
  await goto(page, '/przewoznik/flota');
  await shot(page, 'frontend/przewoznik-flota');
  await goto(page, '/przewoznik/firma');
  await shot(page, 'frontend/przewoznik-firma');

  const phone = await open(browser, PHONE, 'light', 'przewoznik2@example.com');
  await goto(phone, '/rezerwacja');
  await expect(phone.getByRole('button', { name: /Rezerwuj start o/ }).first()).toBeVisible({
    timeout: 20_000,
  });
  await shot(phone, 'frontend/rezerwacja-telefon');
  const blocked = await open(browser, PHONE, 'dark', 'przewoznik6@example.com');
  await goto(blocked, '/przewoznik');
  await shot(blocked, 'frontend/przewoznik-blokada-telefon-ciemny');
});

test('dyspozytor: kalendarz, kolejka, tabela, szczegóły, statystyki', async ({ browser }) => {
  const page = await open(browser, DESKTOP, 'light', 'dyspozytor@yardslot.test');
  await goto(page, '/panel');
  await shot(page, 'frontend/panel-kalendarz-tydzien');
  await page
    .locator('header')
    .first()
    .screenshot({ path: `${OUT}frontend/naglowek-na-zywo.png` });
  await calendarView(page, 'Miesiąc');
  await shot(page, 'frontend/panel-kalendarz-miesiac');
  await page
    .getByTitle(/tego dnia/)
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'frontend/panel-kalendarz-wiecej-okno');
  await page.keyboard.press('Escape');

  await goto(page, '/panel/weryfikacja');
  await shot(page, 'frontend/panel-kolejka');

  await goto(page, '/panel/awizacje?status=CONFIRMED,PENDING_VERIFICATION');
  await shot(page, 'frontend/panel-tabela-filtry');
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer
    .getByRole('textbox', { name: 'Dodaj notatkę' })
    .fill('Kierowca dzwonił – przyjazd 10 min później (dane fikcyjne).');
  await drawer.getByRole('button', { name: 'Dodaj notatkę' }).click();
  await shot(page, 'frontend/panel-szuflada');
  await drawer.getByRole('button', { name: 'Edytuj' }).click();
  await expect(page.getByRole('dialog', { name: 'Edycja awizacji' })).toBeVisible();
  await shot(page, 'frontend/panel-edycja');
  await page.keyboard.press('Escape');

  // Usunięcie auta, którego laweta nie zabrała – awizacja potwierdzona z co najmniej 2 autami.
  await goto(page, '/panel/awizacje?status=CONFIRMED&sort=vehicleCount&order=desc');
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nie zabrano auta' }).click();
  await expect(page.getByRole('dialog', { name: 'Auto nie zostało zabrane' })).toBeVisible();
  await shot(page, 'frontend/nie-zabrano-auta');
  await page.keyboard.press('Escape');

  await goto(page, '/panel/statystyki');
  await expect(page.getByRole('heading', { name: 'Mapa obłożenia' })).toBeVisible();
  await shot(page, 'frontend/statystyki-desktop-jasny', { fullPage: true });
  await page.locator('[class*="cell"]:not([class*="cellEmpty"])').nth(12).hover();
  await shot(page, 'frontend/statystyki-podpowiedz');
  const daily = page.locator('section', {
    has: page.getByRole('heading', { name: 'Awizacje dziennie wg typu' }),
  });
  await daily.getByText('Pokaż dane w tabeli').click();
  await daily.screenshot({ path: `${OUT}frontend/statystyki-tabela-danych.png` });

  const dark = await open(browser, DESKTOP, 'dark', 'dyspozytor@yardslot.test');
  await goto(dark, '/panel');
  await shot(dark, 'frontend/panel-kalendarz-ciemny');
  await goto(dark, '/panel/statystyki');
  await expect(dark.getByRole('heading', { name: 'Mapa obłożenia' })).toBeVisible();
  await shot(dark, 'frontend/statystyki-desktop-ciemny', { fullPage: true });

  const phone = await open(browser, PHONE, 'light', 'dyspozytor@yardslot.test');
  await goto(phone, '/panel');
  await shot(phone, 'frontend/panel-telefon');
  await goto(phone, '/panel/statystyki');
  await expect(phone.getByRole('heading', { name: 'Mapa obłożenia' })).toBeVisible();
  await shot(phone, 'frontend/statystyki-telefon');
});

test('brama: telefon i tablet', async ({ browser }) => {
  const phone = await open(browser, PHONE, 'light', 'brama@yardslot.test');
  await goto(phone, '/brama');
  await shot(phone, 'frontend/brama-telefon', { fullPage: true });
  const tablet = await open(browser, TABLET, 'dark', 'brama@yardslot.test');
  await goto(tablet, '/brama');
  await shot(tablet, 'frontend/brama-tablet-ciemny');
});

test('administrator: konta, przewoźnicy, plac, audyt', async ({ browser }) => {
  const page = await open(browser, DESKTOP, 'light', 'admin@yardslot.test');
  await goto(page, '/admin');
  await shot(page, 'frontend/admin-uzytkownicy');
  await page.getByRole('button', { name: 'Nowe konto' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel(/^Imię/).fill('Celina');
  await form.getByLabel(/^Nazwisko/).fill('Przykładowa');
  await form.getByLabel(/^E-mail/).fill(`celina.przykladowa.${Date.now()}@yardslot.test`);
  await form.getByLabel(/^Rola/).selectOption('DISPATCHER');
  await form.getByRole('button', { name: /Utwórz|Zapisz/ }).click();
  await expect(page.getByText(/Hasło tymczasowe/).first()).toBeVisible();
  await shot(page, 'frontend/admin-haslo-tymczasowe');
  await page.keyboard.press('Escape');

  await goto(page, '/admin/przewoznicy');
  await shot(page, 'frontend/admin-przewoznicy');
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'frontend/admin-firma-okno');
  await page.keyboard.press('Escape');

  await goto(page, '/admin/plac');
  await shot(page, 'frontend/admin-plac', { fullPage: true });
  // Podgląd wpływu blokady (liczy się sam po wpisaniu przedziału) – najbliższy dzień roboczy.
  const workday = new Date();
  do workday.setDate(workday.getDate() + 1);
  while (workday.getDay() === 0 || workday.getDay() === 6);
  const day = workday.toLocaleDateString('sv-SE');
  const closureForm = page.locator('form', {
    has: page.getByRole('heading', { name: 'Dodaj blokadę' }),
  });
  await closureForm.getByLabel(/^Od/).fill(`${day}T08:00`);
  await closureForm.getByLabel(/^Do/).fill(`${day}T14:00`);
  await closureForm.getByLabel(/^Powód/).fill('Przegląd bramy wjazdowej');
  await expect(closureForm.getByText(/W tym czasie/)).toBeVisible();
  await closureForm.scrollIntoViewIfNeeded();
  await closureForm.screenshot({ path: `${OUT}frontend/admin-blokada-wplyw.png` });

  await goto(page, '/admin/audyt');
  await shot(page, 'frontend/admin-audyt');

  const phone = await open(browser, PHONE, 'dark', 'admin@yardslot.test');
  await goto(phone, '/admin/plac');
  await phone.getByRole('heading', { name: 'Godziny pracy' }).scrollIntoViewIfNeeded();
  await shot(phone, 'frontend/admin-godziny-telefon-ciemny');
});

test('back-end: Swagger, odpowiedzi błędów, maile', async ({ browser }) => {
  const page = await open(browser, DESKTOP);
  await page.goto(`http://localhost:${E2E_API_PORT}/api/docs`);
  await expect(page.getByText('YardSlot API').first()).toBeVisible();
  await shot(page, 'backend/swagger');
  const op = page
    .locator('.opblock', { hasText: '/api/v1/carrier/appointments' })
    .filter({ hasText: 'POST' })
    .first();
  await op.locator('.opblock-summary').click();
  await page.waitForTimeout(500);
  await op.screenshot({ path: `${OUT}backend/swagger-rezerwacja.png` });

  // Prawdziwe odpowiedzi API pokazane jako sformatowany JSON.
  const api = await request.newContext();
  await api.post(`${API}/auth/login`, {
    data: { email: 'przewoznik1@example.com', password: DEMO_PASSWORD },
  });
  const csrf = (await api.storageState()).cookies.find((c) => c.name === 'ys_csrf')?.value ?? '';
  const invalid = await api.post(`${API}/carrier/appointments`, {
    headers: { 'X-CSRF-Token': csrf },
    data: {
      type: 'PICKUP',
      startAt: 'jutro',
      vehicleCount: 2,
      documentNumber: '',
      vins: ['ABC'],
      truckPlate: 'X',
    },
  });
  const unauthorized = await (await request.newContext()).get(`${API}/appointments`);
  const showJson = async (title: string, status: number, body: unknown, name: string) => {
    await page.setContent(
      `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:24px;background:#1c1d20;color:#f2f2ee;font:15px/1.5 Consolas,monospace">
       <div style="color:#b4b5b8;margin-bottom:12px">${title}</div>
       <div style="color:${status >= 400 ? '#ffb4ab' : '#9be3b0'};margin-bottom:12px">HTTP ${status}</div>
       <pre style="margin:0;white-space:pre-wrap">${JSON.stringify(body, null, 2).replace(/</g, '&lt;')}</pre></body>`,
    );
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.screenshot({ path: `${OUT}backend/${name}.png`, fullPage: true });
  };
  await showJson(
    'POST /api/v1/carrier/appointments – niepoprawne dane',
    invalid.status(),
    await invalid.json(),
    'walidacja-422',
  );
  await showJson(
    'GET /api/v1/appointments – bez logowania',
    unauthorized.status(),
    await unauthorized.json(),
    'brak-logowania-401',
  );

  // Maile w Mailpicie (skrzynka testowa): potwierdzenie z QR wysłane po rezerwacji przewoźnika.
  const mailpit = await request.newContext();
  let id: string | undefined;
  await expect(async () => {
    const res = await mailpit.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: 'to:"przewoznik1@example.com" subject:potwierdzona' },
    });
    id = ((await res.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
    expect(id).toBeDefined();
  }).toPass({ timeout: 30_000 });
  const mailPage = await open(browser, { viewport: { width: 1440, height: 1000 } });
  await mailPage.goto(MAILPIT_URL);
  await mailPage.waitForLoadState('networkidle');
  await mailPage.screenshot({ path: `${OUT}backend/mailpit-lista.png` });
  await mailPage.goto(`${MAILPIT_URL}/view/${id}`);
  await mailPage.waitForLoadState('networkidle');
  await mailPage.waitForTimeout(1000);
  await mailPage.screenshot({ path: `${OUT}backend/mailpit-potwierdzenie.png`, fullPage: true });
});
