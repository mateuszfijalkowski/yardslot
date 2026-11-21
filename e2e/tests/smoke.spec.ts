import { expect, test } from '@playwright/test';

test.describe('Smoke: front + API', () => {
  test('strona główna ładuje się po polsku i łączy z API', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('YardSlot');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
    await expect(page.getByRole('heading', { level: 1, name: 'YardSlot' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Działa');
  });

  test('układ mieści się w szerokości ekranu (brak poziomego scrolla)', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
