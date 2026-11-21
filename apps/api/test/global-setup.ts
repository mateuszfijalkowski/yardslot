import { execSync } from 'node:child_process';
import { testEnv } from './test-env.js';

/**
 * Raz przed wszystkimi testami e2e: migracje na bazie testowej (`yardslot_test`).
 * Dzięki temu CI i lokalne uruchomienie nie potrzebują osobnego kroku `migrate deploy`.
 */
export default function setup(): void {
  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testEnv['DATABASE_URL'], PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
}
