-- Plany najczęstszych zapytań (odpowiedniki zapytań Prisma z API) na bazie yardslot_perf.
--   docker compose exec -T postgres psql -U yardslot -d yardslot_perf -f - < scripts/perf/explain.sql
-- Wynik do porównania przed/po indeksach.
\set QUIET on
\pset pager off
SELECT set_config('perf.yard', (SELECT "id"::text FROM "Yard" ORDER BY "createdAt" LIMIT 1), false);
SELECT set_config('perf.company', (SELECT "id"::text FROM "CarrierCompany" ORDER BY "name" LIMIT 1), false);

\echo '== Q1 dostępność dnia (silnik rezerwacji, w transakcji z blokadą)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id", "startAt", "endAt", "vehicleCount" FROM "Appointment"
WHERE "yardId" = current_setting('perf.yard')::uuid
  AND "status" IN ('PENDING_VERIFICATION', 'CONFIRMED', 'CHECKED_IN')
  AND "startAt" < now() + interval '3 days' AND "endAt" > now() + interval '2 days';

\echo '== Q2 kolejka do weryfikacji (status, od najbliższego)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id" FROM "Appointment" WHERE "status" = 'PENDING_VERIFICATION'
ORDER BY "startAt" ASC, "id" ASC LIMIT 20;

\echo '== Q3 lista awizacji – najnowsze terminy, bez filtra (strona 1) + licznik'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id" FROM "Appointment" ORDER BY "startAt" DESC, "id" ASC LIMIT 20;
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT count(*) FROM "Appointment";

\echo '== Q4 wyszukiwarka (nr ref., dokument, kontakt, firma, rejestracja, VIN)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
-- Postać jak z Prisma: warunek na firmę jako podzapytanie (relacja w OR).
SELECT a."id" FROM "Appointment" a
WHERE a."referenceNumber" ILIKE '%0012345%' OR a."checkInCode" = '0012345'
   OR a."truckPlate" LIKE '%0012345%' OR a."trailerPlate" LIKE '%0012345%'
   OR a."documentNumber" ILIKE '%0012345%' OR a."vins" @> ARRAY['0012345']
   OR a."contactName" ILIKE '%0012345%'
   OR a."carrierCompanyId" IN (SELECT c."id" FROM "CarrierCompany" c WHERE c."name" ILIKE '%0012345%')
ORDER BY a."startAt" ASC, a."id" ASC LIMIT 20;

\echo '== Q5 panel przewoźnika – moje awizacje (najnowsze)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id" FROM "Appointment" WHERE "carrierCompanyId" = current_setting('perf.company')::uuid
ORDER BY "startAt" DESC, "id" ASC LIMIT 20;

\echo '== Q6 statystyki – obłożenie z 90 dni (generate_series po godzinach)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT extract(isodow FROM h)::int, extract(hour FROM h)::int, count(*)
FROM "Appointment" a,
  generate_series(date_trunc('hour', a."startAt" AT TIME ZONE 'Europe/Warsaw'),
                  (a."endAt" AT TIME ZONE 'Europe/Warsaw') - interval '1 second', interval '1 hour') h
WHERE a."yardId" = current_setting('perf.yard')::uuid
  AND a."startAt" >= now() - interval '90 days' AND a."startAt" < now()
  AND a."status"::text <> ALL (ARRAY['REJECTED', 'CANCELLED'])
GROUP BY 1, 2;

\echo '== Q3b lista z zakresem dni (np. tydzień) – sortowanie po terminie + licznik'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id" FROM "Appointment" WHERE "startAt" >= now() - interval '30 days' AND "startAt" < now() - interval '23 days'
ORDER BY "startAt" ASC, "id" ASC LIMIT 20;
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT count(*) FROM "Appointment" WHERE "startAt" >= now() - interval '30 days' AND "startAt" < now() - interval '23 days';

echo '== Q7 zadanie no-show (co 5 min)'
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT "id" FROM "Appointment" WHERE "status" = 'CONFIRMED' AND "startAt" < now() - interval '1 hour';
