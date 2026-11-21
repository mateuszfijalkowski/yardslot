import { execSync } from 'node:child_process';
import { E2E_ENV } from './e2e-env.js';

/**
 * Przed testami E2E: baza `yardslot_e2e` (założona, jeśli nie istnieje) → migracje → świeże dane
 * demo (seed – daty względem „dziś”). Bez operacji niszczących na innych bazach.
 */
export default function globalSetup(): void {
  const env = { ...process.env, ...E2E_ENV };
  const run = (command: string) =>
    execSync(command, { stdio: 'inherit', env, cwd: new URL('../apps/api', import.meta.url) });
  run('pnpm exec tsx prisma/ensure-database.ts');
  run('pnpm exec prisma migrate deploy');
  run('pnpm exec tsx prisma/seed.ts');
}
