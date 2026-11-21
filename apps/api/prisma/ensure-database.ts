/**
 * Zakłada bazę z DATABASE_URL, jeśli nie istnieje (bez usuwania czegokolwiek).
 * Używane przez testy E2E (Playwright) – osobna baza `yardslot_e2e`, żeby testy nie ruszały
 * bazy deweloperskiej. Dalej: `prisma migrate deploy` + seed danych demo.
 *   DATABASE_URL=... tsx prisma/ensure-database.ts
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('Brak DATABASE_URL');

const target = new URL(url);
const database = decodeURIComponent(target.pathname.slice(1));
if (!/^[a-z0-9_]+$/i.test(database)) throw new Error(`Niedozwolona nazwa bazy: ${database}`);

// Połączenie z bazą serwisową `postgres` na tym samym serwerze.
const admin = new URL(url);
admin.pathname = '/postgres';
admin.search = '';
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: admin.toString() }) });

try {
  const rows = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ${database}) AS "exists"`;
  if (rows[0]?.exists) {
    console.log(`Baza ${database} istnieje.`);
  } else {
    // Nazwa sprawdzona wzorcem wyżej – CREATE DATABASE nie przyjmuje parametrów.
    await prisma.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
    console.log(`Utworzono bazę ${database}.`);
  }
} finally {
  await prisma.$disconnect();
}
