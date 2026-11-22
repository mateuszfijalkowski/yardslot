import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { loginAs } from './helpers.js';

/**
 * Panel statystyk: dane z seeda, wykresy z tabelami danych, brak poziomego
 * przewijania i naruszeń dostępności (axe) – na każdym urządzeniu, w jasnym i ciemnym motywie.
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`statystyki – motyw ${scheme === 'light' ? 'jasny' : 'ciemny'}`, () => {
    test.use({ colorScheme: scheme });

    test('dyspozytor: kafelki, wykresy, tabela danych, axe', async ({ page }) => {
      await loginAs(page, 'dyspozytor@yardslot.test');
      await page.goto('/panel/statystyki');
      // Pierwsze wejście ładuje fragment paczki ze statystykami – w WebKit bywa wolniejsze.
      await expect(page.getByRole('heading', { level: 1, name: 'Statystyki' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText('Średnio aut na awizację')).toBeVisible();
      for (const title of ['Awizacje dziennie wg typu', 'Mapa obłożenia', 'Punktualność']) {
        await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
      }

      // Zmiana zakresu – adres i dane się aktualizują.
      await page.getByText('Ostatnie 7 dni').click();
      await expect(page).toHaveURL(/od=\d{4}-\d{2}-\d{2}&do=\d{4}-\d{2}-\d{2}/);

      // Tabela danych pod wykresem (dostępna alternatywa dla wykresu).
      const daily = page.locator('section', {
        has: page.getByRole('heading', { name: 'Awizacje dziennie wg typu' }),
      });
      await daily.getByText('Pokaż dane w tabeli').click();
      await expect(daily.getByRole('table')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        serious.map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(' | ')}`,
        ),
      ).toEqual([]);
    });

    test('ochrona nie ma statystyk (brak zakładki, brak dostępu)', async ({ page }) => {
      await loginAs(page, 'brama@yardslot.test');
      await expect(page.getByRole('link', { name: 'Statystyki' })).toHaveCount(0);
      await page.goto('/panel/statystyki');
      await expect(page.getByText('Brak dostępu')).toBeVisible({ timeout: 15_000 });
    });
  });
}
