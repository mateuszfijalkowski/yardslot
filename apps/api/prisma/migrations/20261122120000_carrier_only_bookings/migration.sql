-- ADR 0015: rezerwują tylko przewoźnicy z kontem – bez rezerwacji gościa i linku zarządzania.
-- Migracja napisana ręcznie (prisma migrate dev nie usuwa kolumn z danymi w trybie nieinteraktywnym).

-- 1) Awizacje gości (w repo wyłącznie fikcyjne dane demo) – usuwane razem z historią, notatkami
--    i tokenami linków (ON DELETE CASCADE).
DELETE FROM "Appointment" WHERE "carrierCompanyId" IS NULL;

-- 2) Link zarządzania dla gościa.
DROP TABLE "ManageToken";

-- 3) Firma zawsze z konta przewoźnika.
ALTER TABLE "Appointment" DROP COLUMN "companyName";
ALTER TABLE "Appointment" ALTER COLUMN "carrierCompanyId" SET NOT NULL;

-- 4) Aktor GUEST znika z typu wyliczeniowego (Postgres nie usuwa wartości – nowy typ i rzutowanie).
ALTER TYPE "ActorType" RENAME TO "ActorType_old";
CREATE TYPE "ActorType" AS ENUM ('USER', 'SYSTEM');
ALTER TABLE "AppointmentEvent"
  ALTER COLUMN "actorType" TYPE "ActorType" USING ("actorType"::text::"ActorType");
DROP TYPE "ActorType_old";

-- 5) Plac: retencja obejmuje dane osobowe w każdej awizacji (CHECK aktualizuje się z nazwą kolumny)
--    i nowa reguła „wymagaj zatwierdzenia dyspozytora”.
ALTER TABLE "Yard" RENAME COLUMN "guestDataRetentionDays" TO "personalDataRetentionDays";
ALTER TABLE "Yard" ADD COLUMN "requireDispatcherApproval" BOOLEAN NOT NULL DEFAULT false;
