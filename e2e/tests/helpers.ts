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
  await expect(page).toHaveURL(/\/panel|\/przewoznik|\/brama/);
}
