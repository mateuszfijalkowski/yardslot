import { expect, type Page, type TestInfo } from '@playwright/test';
import { DEMO_PASSWORD } from '../e2e-env.js';

const PROJECTS = ['desktop-chrome', 'tablet-ipad', 'phone-pixel', 'phone-iphone'];

/** Indeks urządzenia – testy równoległe na 4 urządzeniach wybierają różne terminy/zgłoszenia. */
export function deviceIndex(testInfo: TestInfo): number {
  return Math.max(0, PROJECTS.indexOf(testInfo.project.name));
}

export async function loginAs(page: Page, email: string): Promise<void> {
  await page.goto('/logowanie');
  await page.getByLabel(/^E-mail/).fill(email);
  await page.getByLabel(/^Hasło/).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page).toHaveURL(/\/panel|\/przewoznik|\/brama|\/rezerwacja/);
}

/**
 * „Dalej” → oczekiwany krok. Klik tylko, gdy krok jeszcze się nie pokazał – w wolnym WebKit (CI)
 * pojedynczy dotyk potrafi trafić w moment przebudowy układu; ponowienie nie przeskoczy kroku.
 */
export async function nextStep(page: Page, heading: RegExp): Promise<void> {
  const target = page.getByRole('heading', { level: 2, name: heading });
  await expect(async () => {
    if (!(await target.isVisible())) await page.getByRole('button', { name: 'Dalej' }).click();
    await expect(target).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}
