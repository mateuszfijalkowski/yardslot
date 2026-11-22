import { expect, test } from '@playwright/test';
import { deviceIndex, loginAs, nextStep } from './helpers.js';

/**
 * Przewoźnik z kontem (panel przewoźnika, blokada przy wygasłym OCP):
 * rezerwacja z danymi z konta i zapisaną lawetą → awizacja od razu potwierdzona (plac bez
 * wymogu zatwierdzenia – ustawienie domyślne seeda).
 */
test('przewoźnik: rezerwacja z zapisaną lawetą → potwierdzona w panelu', async ({
  page,
}, testInfo) => {
  // Logowanie + kalendarz + 5 kroków formularza: w WebKit na CI potrafi przekroczyć 30 s.
  test.slow();
  await loginAs(page, 'przewoznik1@example.com');
  await page.goto('/przewoznik');
  await expect(page.getByRole('heading', { level: 1, name: 'Moje awizacje' })).toBeVisible();

  await page.getByRole('link', { name: 'Nowa awizacja' }).click();
  const slots = page.getByRole('button', { name: /Rezerwuj start o/ });
  // Pierwsze wejście ładuje kalendarz (osobny fragment paczki) – przy 4 równoległych
  // urządzeniach w trybie dev bywa wolniejsze niż domyślne 5 s.
  await expect(slots.first()).toBeVisible({ timeout: 15_000 });
  // Inne godziny niż booking.spec i inne dla każdego urządzenia / ponowienia.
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
  await nextStep(page, /Kontakt i uwagi/);
  // Kontakt z konta – bez pól do wypełnienia.
  await expect(page.getByText(/przewoznik1@example\.com/)).toBeVisible();
  await nextStep(page, /Podsumowanie/);

  await page.getByRole('button', { name: 'Zarezerwuj' }).click();
  // Testy równoległe (inne urządzenia) mogą zająć termin – wtedy propozycja i ponowna wysyłka.
  const conflict = page.getByText('Wybierz jeden z najbliższych wolnych terminów:');
  await expect(async () => {
    if (await conflict.isVisible()) {
      await page.getByRole('alert').getByRole('button').first().click();
      await page.getByRole('button', { name: 'Zarezerwuj' }).click();
    }
    await expect(page).toHaveURL(/\/rezerwacja\/potwierdzenie\//, { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });

  // Ze strony potwierdzenia do szczegółów w panelu.
  await page.getByRole('link', { name: /Szczegóły w panelu/ }).click();
  await expect(page).toHaveURL(/\/przewoznik\?awizacja=/);
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('Potwierdzona').first()).toBeVisible();
  await expect(drawer.getByText(/^[2-9A-HJKMNP-Z]{8}$/)).toBeVisible();
});

test('przewoźnik z wygasłym OCP: blokada widoczna w panelu', async ({ page }) => {
  await loginAs(page, 'przewoznik6@example.com');
  await page.goto('/przewoznik');
  await expect(page.getByRole('alert').filter({ hasText: 'Rezerwacja zablokowana' })).toBeVisible();
  await expect(page.getByText(/Polisa OCP wygasła/)).toBeVisible();
});
