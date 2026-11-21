import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Zmienne środowiskowe czytamy z root monorepo (jeden plik .env dla api, web i docker compose).
const ENV_DIR = '../../';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ENV_DIR, '');
  const apiPort = env['API_PORT'] ?? '3000';
  const webPort = Number(env['WEB_PORT'] ?? 5173);

  return {
    plugins: [react()],
    envDir: ENV_DIR,
    server: {
      port: webPort,
      strictPort: true,
      // W dev front i API są pod jednym originem (proxy) – prostsze ciasteczka httpOnly i brak CORS.
      proxy: {
        '/api': { target: `http://localhost:${apiPort}`, changeOrigin: false },
      },
    },
    preview: { port: webPort, strictPort: true },
    css: {
      modules: { localsConvention: 'camelCaseOnly' },
      // W modułach: `@use 'mixins' as *;` bez ścieżek względnych.
      preprocessorOptions: {
        scss: { loadPaths: [fileURLToPath(new URL('./src/styles', import.meta.url))] },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/test/**'],
        reporter: ['text', 'lcov'],
      },
    },
  };
});
