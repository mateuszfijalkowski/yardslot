-- E3: tokeny linku zarządzania w osobnej tabeli (każdy mail z linkiem – własny token),
-- wersja wydarzenia .ics, wymuszona zmiana hasła, znacznik ostrzeżenia o wygasającym OCP.

-- CreateTable
CREATE TABLE "ManageToken" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ManageToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManageToken_tokenHash_key" ON "ManageToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ManageToken_appointmentId_idx" ON "ManageToken"("appointmentId");

-- AddForeignKey
ALTER TABLE "ManageToken" ADD CONSTRAINT "ManageToken_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Przeniesienie istniejących tokenów (linki z już wysłanych maili dalej działają).
INSERT INTO "ManageToken" ("id", "appointmentId", "tokenHash", "expiresAt", "createdAt")
SELECT uuidv7(), "id", "manageTokenHash", "manageTokenExpiresAt", "createdAt"
FROM "Appointment"
WHERE "manageTokenHash" IS NOT NULL AND "manageTokenExpiresAt" IS NOT NULL;

-- DropIndex
DROP INDEX "Appointment_manageTokenHash_key";

-- AlterTable
ALTER TABLE "Appointment" DROP COLUMN "manageTokenExpiresAt",
DROP COLUMN "manageTokenHash",
ADD COLUMN     "icsSequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CarrierCompany" ADD COLUMN     "ocpWarningSentFor" DATE;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
