import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Strona design systemu (/dev/ui): dostępność (axe, WCAG 2.2 AA), brak poziomego przewijania
 * i zachowanie okien w prawdziwej przeglądarce – na wszystkich urządzeniach, w obu motywach.
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`/dev/ui – motyw ${scheme === 'light' ? 'jasny' : 'ciemny'}`, () => {
    test.use({ colorScheme: scheme });

    test('brak naruszeń dostępności (axe) i poziomego przewijania', async ({ page }, testInfo) => {
      await page.goto('/dev/ui');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Design system');
      // FullCalendar 7 ma hashowane klasy – czekamy na tytuł okresu w naszym pasku narzędzi.
      await expect(page.locator('#calendar h3')).not.toBeEmpty();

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

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await page.screenshot({
        path: testInfo.outputPath(`dev-ui-${scheme}.png`),
        fullPage: true,
        // WebKit ogranicza zrzut do 32 767 px – na iPhonie (×3) pełna strona wymaga skali CSS.
        scale: 'css',
      });
    });
  });
}

test('okno modalne: fokus w środku, Esc zamyka, fokus wraca do przycisku', async ({ page }) => {
  await page.goto('/dev/ui#dialogs');
  const opener = page.getByRole('button', { name: 'Odrzuć zgłoszenie…' });
  // Klawiatura (jak użytkownik czytnika ekranu); Safari nie daje fokusu przyciskom klikniętym myszą.
  await opener.focus();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Odrzucenie zgłoszenia' });
  await expect(dialog).toBeVisible();
  // Fokus trafia do okna; reszta strony jest nieaktywna (inert) – Tab nie wyjdzie poza okno.
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('przełączniki motywu i zestawu ikon', async ({ page }) => {
  await page.goto('/dev/ui');
  // Klik w segment (etykietę) – tak jak użytkownik; na telefonie tekst bywa ukryty wizualnie.
  const segment = (name: string | RegExp) =>
    page.locator('label', { has: page.getByRole('radio', { name }) });
  await segment('Ciemny').click();
  await expect(page.getByRole('radio', { name: 'Ciemny' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await segment('Systemowy').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');

  await segment(/własny/).click();
  await expect(page.locator('#buttons svg[data-icon="check"]').first()).toHaveAttribute(
    'stroke-linecap',
    'square',
  );
});
