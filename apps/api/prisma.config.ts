/**
 * Konfiguracja Prisma CLI (Prisma 7 nie czyta już `.env` automatycznie).
 * `.env` z katalogu głównego monorepo ładujemy wbudowanym `process.loadEnvFile` (Node ≥ 20.12),
 * bez zależności `dotenv`. Zmienne już ustawione w środowisku (CI, Docker) mają pierwszeństwo.
 */
import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

for (const file of ['.env', '../../.env']) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  // `prisma generate` (np. w buildzie Dockera) nie potrzebuje bazy – URL wymagany tylko przy migracjach.
  ...(process.env['DATABASE_URL'] ? { datasource: { url: process.env['DATABASE_URL'] } } : {}),
});
