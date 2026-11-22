import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config.js';

/**
 * Zrzuty ekranu aplikacji (`pnpm screenshots`) – te same serwery testowe i świeża baza demo
 * co testy E2E (dane fikcyjne). Kolejno, jeden worker: zrzuty zmieniają dane (rezerwacja, konto).
 * Urządzenia i motywy wybiera sam skrypt (`screenshots/screens.spec.ts`).
 */
export default defineConfig({
  ...baseConfig,
  testDir: './screenshots',
  outputDir: './test-results/screenshots',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [['list']],
  projects: [{ name: 'screens' }],
});
