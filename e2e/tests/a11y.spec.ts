import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { loginAs } from './helpers.js';

/**
 * Dostępność wszystkich widoków (WCAG 2.2 AA, axe) i brak poziomego przewijania – każda rola,
 * oba motywy, cztery urządzenia. Uzupełnia szczegółowe testy widoków (stats, dev-ui).
 */
const VIEWS: { role: string; email: string; paths: string[] }[] = [
  {
    role: 'przewoźnik',
    email: 'przewoznik4@example.com',
    paths: [
      '/rezerwacja',
      '/rezerwacja/formularz',
      '/przewoznik',
      '/przewoznik/flota',
      '/przewoznik/firma',
    ],
  },
  {
    role: 'dyspozytor',
    email: 'dyspozytor2@yardslot.test',
    paths: ['/panel', '/panel/weryfikacja', '/panel/awizacje', '/brama', '/konto/haslo'],
  },
  {
    role: 'admin',
    email: 'admin@yardslot.test',
    paths: ['/admin', '/admin/przewoznicy', '/admin/plac', '/admin/audyt'],
  },
];

async function audit(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`dostępność – motyw ${scheme === 'light' ? 'jasny' : 'ciemny'}`, () => {
    test.use({ colorScheme: scheme });

    test('logowanie', async ({ page }) => {
      await page.goto('/logowanie');
      await expect(page.getByRole('heading', { level: 1, name: 'Logowanie' })).toBeVisible();
      expect(await audit(page)).toEqual([]);
    });

    for (const view of VIEWS) {
      test(`${view.role}: wszystkie widoki`, async ({ page }) => {
        test.slow();
        await loginAs(page, view.email);
        const problems: string[] = [];
        for (const path of view.paths) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
          await page.waitForLoadState('networkidle');
          for (const p of await audit(page)) problems.push(`${path} → ${p}`);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) problems.push(`${path} → poziome przewijanie ${overflow}px`);
        }
        expect(problems).toEqual([]);
      });
    }
  });
}
