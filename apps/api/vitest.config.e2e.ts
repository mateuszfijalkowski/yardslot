import { defineConfig } from 'vitest/config';
import { testEnv } from './test/test-env.js';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    env: testEnv,
    // Testy e2e współdzielą bazę testową – uruchamiamy pliki sekwencyjnie.
    fileParallelism: false,
  },
});
