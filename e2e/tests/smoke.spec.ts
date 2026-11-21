import { expect, test } from '@playwright/test';

test.describe('Smoke: front + API', () => {
  test('strona główna po polsku: kalendarz dostępności z danymi z API', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('YardSlot');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Zarezerwuj przyjazd' }),
    ).toBeVisible();
    // Dane placu z API (godziny pracy) i wolne godziny najbliższego dnia.
    await expect(page.getByText('Plac Demo YardSlot')).toBeVisible();
    await expect(page.getByRole('button', { name: /Rezerwuj start o/ }).first()).toBeVisible();
  });

  test('układ mieści się w szerokości ekranu (brak poziomego scrolla)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Rezerwuj start o/ }).first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('nieznany adres → strona „Nie ma takiej strony”', async ({ page }) => {
    await page.goto('/nie-ma-takiej-strony');
    await expect(page.getByText('Nie ma takiej strony')).toBeVisible();
  });
});
