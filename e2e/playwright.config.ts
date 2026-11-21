import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env['CI'];
const webPort = Number(process.env['WEB_PORT'] ?? 5173);
const apiPort = Number(process.env['API_PORT'] ?? 3000);
const baseURL = `http://localhost:${webPort}`;

/**
 * Testy uruchamiane na trzech klasach urządzeń (wymaganie projektu):
 * desktop, tablet (iPad – brama/dyspozytor), smartfon (Android + iOS – ochrona przy bramie).
 */
export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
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
  // API (zbudowane) + front (Vite). Lokalnie używa już działających serwerów, jeśli są.
  webServer: [
    {
      command: 'pnpm --filter @yardslot/api start',
      url: `http://localhost:${apiPort}/api/health`,
      reuseExistingServer: !isCI,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'pnpm --filter @yardslot/web dev',
      url: baseURL,
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
