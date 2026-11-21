import { expect, test } from '@playwright/test';
import { deviceIndex, loginAs, nextStep } from './helpers.js';

/**
 * Przewoźnik z kontem (panel przewoźnika, blokada przy wygasłym OCP):
 * rezerwacja z danymi z konta i zapisaną lawetą → awizacja od razu potwierdzona.
 */
test('przewoźnik: rezerwacja z zapisaną lawetą → potwierdzona w panelu', async ({
  page,
}, testInfo) => {
  await loginAs(page, 'przewoznik1@example.com');
  await expect(page).toHaveURL(/\/przewoznik$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Moje awizacje' })).toBeVisible();

  await page.getByRole('link', { name: 'Nowa awizacja' }).click();
  const slots = page.getByRole('button', { name: /Rezerwuj start o/ });
  await expect(slots.first()).toBeVisible();
  // Inne godziny niż booking.spec (gość) i inne dla każdego urządzenia / ponowienia.
  const offset = 30 + deviceIndex(testInfo) * 5 + testInfo.retry * 11;
  const count = await slots.count();
  await slots.nth(offset % Math.max(count, 1)).click();
  await nextStep(page, /Laweta i kierowca/);

  // Zapisana laweta wypełnia rejestracje.
  const saved = page.getByLabel('Zapisana laweta');
  await saved.selectOption({ index: 1 });
  await expect(page.getByLabel(/^Numer rejestracyjny lawety/)).not.toHaveValue('');
  await nextStep(page, /Dokument i VIN/);

  await page.getByLabel(/^Numer dokumentu/).fill('WZ/E2E/CARRIER');
  await nextStep(page, /Kontakt/);
  // Kontakt z konta – tylko do odczytu.
  await expect(page.getByLabel(/^E-mail/)).toHaveValue('przewoznik1@example.com');
  await expect(page.getByLabel(/^E-mail/)).toHaveAttribute('readonly', '');
  await nextStep(page, /Podsumowanie/);

  await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
  // Testy równoległe (inne urządzenia, gość) mogą zająć termin – wtedy propozycja i ponowna wysyłka.
  const conflict = page.getByText('Wybierz jeden z najbliższych wolnych terminów:');
  await expect(async () => {
    if (await conflict.isVisible()) {
      await page.getByRole('alert').getByRole('button').first().click();
      await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
    }
    await expect(page).toHaveURL(/\/przewoznik\?awizacja=/, { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('Potwierdzona').first()).toBeVisible();
  await expect(drawer.getByText(/^[2-9A-HJKMNP-Z]{8}$/)).toBeVisible();
});

test('przewoźnik z wygasłym OCP: blokada widoczna w panelu', async ({ page }) => {
  await loginAs(page, 'przewoznik6@example.com');
  await expect(page.getByRole('alert').filter({ hasText: 'Rezerwacja zablokowana' })).toBeVisible();
  await expect(page.getByText(/Polisa OCP wygasła/)).toBeVisible();
});
