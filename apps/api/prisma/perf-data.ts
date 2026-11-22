/**
 * Dane do testów wydajności: N historycznych awizacji (domyślnie 100 000) w bazie z DATABASE_URL,
 * generowanych w SQL (`generate_series`) – kilka sekund zamiast minut. Uruchamiać TYLKO na
 * osobnej bazie (`yardslot_perf`) po seedzie danych demo; skrypt odmawia pracy na innej bazie.
 * Dane fikcyjne: firmy z seeda, rejestracje i dokumenty syntetyczne, bez osób.
 *   DATABASE_URL=.../yardslot_perf PERF_APPOINTMENTS=100000 tsx prisma/perf-data.ts
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('Brak DATABASE_URL');
const database = decodeURIComponent(new URL(url).pathname.slice(1));
if (database !== 'yardslot_perf') {
  throw new Error(`Dane wydajnościowe tylko w bazie yardslot_perf (podano: ${database}).`);
}
const count = Number(process.env['PERF_APPOINTMENTS'] ?? 100_000);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
try {
  const started = Date.now();
  // Awizacje z ostatnich ~2 lat (przed horyzontem danych demo), statusy jak w życiu placu.
  const inserted = await prisma.$executeRaw`
    WITH yard AS (SELECT "id" FROM "Yard" ORDER BY "createdAt" LIMIT 1),
         companies AS (SELECT array_agg("id" ORDER BY "id") AS ids FROM "CarrierCompany"),
         src AS (
           SELECT n,
                  date_trunc('hour', now() - interval '20 days' - (n % 700) * interval '1 day')
                    + ((n * 7) % 16 + 6) * interval '1 hour' AS start_at,
                  1 + (n % 6) AS vehicles,
                  CASE WHEN n % 10 < 6 THEN 'DELIVERY' ELSE 'PICKUP' END AS kind
           FROM generate_series(1, ${count}::int) AS n
         )
    INSERT INTO "Appointment" (
      "id", "referenceNumber", "yardId", "type", "status", "startAt", "endAt", "vehicleCount",
      "documentNumber", "vins", "truckPlate", "contactName", "contactEmail", "carrierCompanyId",
      "arrivedLate", "checkInCode", "createdAt", "updatedAt"
    )
    SELECT uuidv7(), 'YP-' || lpad(n::text, 7, '0'), (SELECT "id" FROM yard),
           kind::"AppointmentType",
           (CASE WHEN n % 20 = 0 THEN 'CANCELLED' WHEN n % 33 = 0 THEN 'REJECTED'
                 WHEN n % 25 = 0 THEN 'NO_SHOW' ELSE 'COMPLETED' END)::"AppointmentStatus",
           start_at, start_at + (20 + 10 * vehicles) * interval '1 minute', vehicles,
           'WZ/PERF/' || n,
           CASE WHEN kind = 'PICKUP'
                THEN array(SELECT 'PERF' || lpad((n * 10 + v)::text, 13, '0') FROM generate_series(1, vehicles) v)
                ELSE '{}'::text[] END,
           'PF' || lpad((n % 99999)::text, 5, '0'),
           'Dział planowania (dane wydajnościowe)', 'planowanie@perf.example.com',
           (SELECT ids[1 + n % array_length(ids, 1)] FROM companies),
           n % 9 = 0, 'P' || lpad(n::text, 7, '0'),
           start_at - (1 + n % 240) * interval '1 hour', start_at
    FROM src`;
  await prisma.$executeRawUnsafe('ANALYZE "Appointment"');
  console.log(`Dodano ${inserted} awizacji w ${((Date.now() - started) / 1000).toFixed(1)} s.`);
} finally {
  await prisma.$disconnect();
}
