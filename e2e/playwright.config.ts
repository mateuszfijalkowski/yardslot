import { defineConfig, devices } from '@playwright/test';
import { E2E_API_ENV, E2E_ENV, E2E_WEB_PORT } from './e2e-env.js';

const isCI = !!process.env['CI'];
const baseURL = `http://localhost:${E2E_WEB_PORT}`;

/**
 * Testy uruchamiane na trzech klasach urządzeń (wymaganie projektu):
 * desktop, tablet (iPad – brama/dyspozytor), smartfon (Android + iOS – ochrona przy bramie).
 *
 * Własne serwery (API :3100, front :5180) i własna baza `yardslot_e2e` z danymi demo – testy nie
 * kolidują z `pnpm dev` ani z bazą deweloperską. Przygotowanie bazy: `global-setup.ts`.
 */
export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  ...(isCI ? { workers: 2 } : {}),
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } },
    { name: 'tablet-ipad', use: { ...devices['iPad (gen 11)'] } },
    { name: 'phone-pixel', use: { ...devices['Pixel 7'] } },
    { name: 'phone-iphone', use: { ...devices['iPhone 15'] } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @yardslot/api start',
      url: `http://localhost:${E2E_ENV.API_PORT}/api/health`,
      env: { ...process.env, ...E2E_API_ENV },
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'pnpm --filter @yardslot/web dev',
      url: baseURL,
      env: { ...process.env, ...E2E_ENV },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
