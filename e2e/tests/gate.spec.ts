import { expect, test } from '@playwright/test';
import { loginAs } from './helpers.js';

/**
 * Widok bramy (ochrona) na każdym urządzeniu: start po zalogowaniu, wjazd kodem (walidacja,
 * nieznany kod), skaner QR. Sam wjazd/wyjazd (zależny od dnia awizacji) sprawdzają testy e2e API.
 */
test('ochrona: brama – wjazd kodem i skaner QR', async ({ page }) => {
  await loginAs(page, 'brama@yardslot.test');
  await expect(page).toHaveURL(/\/brama$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Brama' })).toBeVisible();

  const code = page.getByLabel(/Kod wjazdu/);
  await code.fill('abc');
  await page.getByRole('button', { name: 'Wjazd', exact: true }).first().click();
  await expect(page.getByText(/Kod ma 8 znaków/)).toBeVisible();

  await code.fill('zzzz2222');
  await expect(code).toHaveValue('ZZZZ2222');
  await page.getByRole('button', { name: 'Wjazd', exact: true }).first().click();
  await expect(page.getByText('Nie znaleziono awizacji o tym kodzie.')).toBeVisible();

  await page.getByRole('button', { name: 'Skanuj QR' }).click();
  const dialog = page.getByRole('dialog', { name: 'Skanowanie kodu QR' });
  await expect(dialog).toBeVisible();
  // Przeglądarka testowa nie ma kamery – czytelny komunikat zamiast pustego okna.
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Zamknij' }).last().click();
  await expect(dialog).toBeHidden();

  // Filtry z licznikami – zawsze widoczne.
  await expect(page.getByText(/Oczekujące \(\d+\)/)).toBeVisible();
});
