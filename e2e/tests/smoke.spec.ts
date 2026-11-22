import { expect, test } from '@playwright/test';

test.describe('Smoke: front + API', () => {
  test('strona główna po polsku: bez logowania – ekran logowania (ADR 0015)', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/logowanie$/);
    await expect(page).toHaveTitle('YardSlot');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
    await expect(page.getByRole('heading', { level: 1, name: 'Logowanie' })).toBeVisible();
    await expect(page.getByText(/Konta firm przewozowych zakłada administrator/)).toBeVisible();
  });

  test('kalendarz rezerwacji bez logowania → logowanie z adresem powrotu', async ({ page }) => {
    await page.goto('/rezerwacja');
    await expect(page).toHaveURL(/\/logowanie\?next=%2Frezerwacja$/);
    await expect(page.getByRole('button', { name: /Rezerwuj start o/ })).toHaveCount(0);
  });

  test('układ mieści się w szerokości ekranu (brak poziomego scrolla)', async ({ page }) => {
    await page.goto('/logowanie');
    await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeVisible();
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
