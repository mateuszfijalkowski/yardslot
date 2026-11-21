import { expect, test } from '@playwright/test';
import { deviceIndex, loginAs } from './helpers.js';

/** Panel dyspozytora (W6–W9) i role – konta demo z seeda (dane fikcyjne). */
test('dyspozytor: kalendarz, zatwierdzenie z kolejki, szczegóły z historią', async ({
  page,
}, testInfo) => {
  await loginAs(page, 'dyspozytor@yardslot.test');
  await expect(page.getByRole('heading', { level: 1, name: 'Kalendarz placu' })).toBeVisible();

  await page.goto('/panel/weryfikacja');
  await expect(page.getByRole('heading', { level: 1, name: 'Do weryfikacji' })).toBeVisible();
  const cards = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Zatwierdź' }) });
  const card = cards.nth(deviceIndex(testInfo) * 2);
  const reference = (await card.locator('span', { hasText: /^YS-/ }).first().innerText()).trim();
  await card.getByRole('button', { name: 'Zatwierdź' }).click();
  await expect(page.getByText('Awizacja zatwierdzona')).toBeVisible();

  // Tabela: wyszukanie po numerze → szczegóły → historia z zatwierdzeniem.
  await page.goto(`/panel/awizacje?q=${encodeURIComponent(reference)}`);
  await page.getByRole('button', { name: reference }).click();
  const drawer = page.getByRole('dialog', { name: reference });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('Potwierdzona').first()).toBeVisible();
  await expect(drawer.getByText('Zatwierdzono')).toBeVisible();
});

test('ochrona: panel bez kolejki weryfikacji (RBAC także w UI)', async ({ page }) => {
  await loginAs(page, 'brama@yardslot.test');
  await expect(page.getByRole('link', { name: /Do weryfikacji/ })).toHaveCount(0);
  await page.goto('/panel/weryfikacja');
  await expect(page.getByText('Brak dostępu')).toBeVisible();
});

test('gość nie wejdzie do panelu – przekierowanie do logowania', async ({ page }) => {
  await page.goto('/panel/awizacje');
  await expect(page).toHaveURL(/\/logowanie\?next=%2Fpanel%2Fawizacje/);
  await expect(page.getByRole('heading', { level: 1, name: 'Logowanie' })).toBeVisible();
});
