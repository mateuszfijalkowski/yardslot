-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CARRIER', 'GATE', 'DISPATCHER', 'ADMIN');

-- CreateEnum
CREATE TYPE "CarrierCompanyStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "AppointmentType" AS ENUM ('DELIVERY', 'PICKUP');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING_VERIFICATION', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'REJECTED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('GUEST', 'USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AppointmentAction" AS ENUM ('CREATED', 'UPDATED', 'RESCHEDULED', 'APPROVED', 'REJECTED', 'CANCELLED', 'CHECKED_IN', 'CHECKED_OUT', 'MARKED_NO_SHOW');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "carrierCompanyId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "passwordChangedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarrierCompany" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nip" TEXT NOT NULL,
    "status" "CarrierCompanyStatus" NOT NULL DEFAULT 'ACTIVE',
    "contractValidUntil" DATE NOT NULL,
    "ocpInsurer" TEXT NOT NULL,
    "ocpPolicyNumber" TEXT NOT NULL,
    "ocpSumInsured" DECIMAL(14,2) NOT NULL,
    "ocpValidUntil" DATE NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CarrierCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarrierDriver" (
    "id" UUID NOT NULL,
    "carrierCompanyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarrierDriver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarrierTruck" (
    "id" UUID NOT NULL,
    "carrierCompanyId" UUID NOT NULL,
    "truckPlate" TEXT NOT NULL,
    "trailerPlate" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarrierTruck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Yard" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "maxConcurrentTrucks" INTEGER,
    "baseHandlingMinutes" INTEGER NOT NULL,
    "minutesPerVehicle" INTEGER,
    "slotGranularityMinutes" INTEGER NOT NULL,
    "maxVehiclesPerAppointment" INTEGER NOT NULL,
    "bookingHorizonDays" INTEGER NOT NULL,
    "minLeadTimeHours" INTEGER NOT NULL,
    "cancellationCutoffHours" INTEGER NOT NULL,
    "lateToleranceMinutes" INTEGER NOT NULL,
    "noShowAfterMinutes" INTEGER NOT NULL,
    "guestDataRetentionDays" INTEGER NOT NULL DEFAULT 90,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Yard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperatingHours" (
    "id" UUID NOT NULL,
    "yardId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "opensAtMinute" INTEGER,
    "closesAtMinute" INTEGER,

    CONSTRAINT "OperatingHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Closure" (
    "id" UUID NOT NULL,
    "yardId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Closure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" UUID NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "yardId" UUID NOT NULL,
    "type" "AppointmentType" NOT NULL,
    "status" "AppointmentStatus" NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "vehicleCount" INTEGER NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "vins" TEXT[],
    "truckPlate" TEXT NOT NULL,
    "trailerPlate" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "contactName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "companyName" TEXT,
    "carrierCompanyId" UUID,
    "createdByUserId" UUID,
    "carrierNote" TEXT,
    "arrivedLate" BOOLEAN NOT NULL DEFAULT false,
    "checkedInAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "manageTokenHash" TEXT,
    "manageTokenExpiresAt" TIMESTAMPTZ(3),
    "checkInCode" TEXT NOT NULL,
    "reminderSentAt" TIMESTAMPTZ(3),
    "anonymizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceCounter" (
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ReferenceCounter_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "AppointmentNote" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppointmentEvent" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "actorUserId" UUID,
    "actorType" "ActorType" NOT NULL,
    "action" "AppointmentAction" NOT NULL,
    "fromStatus" "AppointmentStatus",
    "toStatus" "AppointmentStatus",
    "reason" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ip" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_carrierCompanyId_idx" ON "User"("carrierCompanyId");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CarrierCompany_nip_key" ON "CarrierCompany"("nip");

-- CreateIndex
CREATE INDEX "CarrierDriver_carrierCompanyId_idx" ON "CarrierDriver"("carrierCompanyId");

-- CreateIndex
CREATE INDEX "CarrierTruck_carrierCompanyId_idx" ON "CarrierTruck"("carrierCompanyId");

-- CreateIndex
CREATE UNIQUE INDEX "OperatingHours_yardId_weekday_key" ON "OperatingHours"("yardId", "weekday");

-- CreateIndex
CREATE INDEX "Closure_yardId_startsAt_idx" ON "Closure"("yardId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_referenceNumber_key" ON "Appointment"("referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_manageTokenHash_key" ON "Appointment"("manageTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_checkInCode_key" ON "Appointment"("checkInCode");

-- CreateIndex
CREATE INDEX "Appointment_yardId_startAt_idx" ON "Appointment"("yardId", "startAt");

-- CreateIndex
CREATE INDEX "Appointment_status_idx" ON "Appointment"("status");

-- CreateIndex
CREATE INDEX "Appointment_carrierCompanyId_startAt_idx" ON "Appointment"("carrierCompanyId", "startAt");

-- CreateIndex
CREATE INDEX "AppointmentNote_appointmentId_createdAt_idx" ON "AppointmentNote"("appointmentId", "createdAt");

-- CreateIndex
CREATE INDEX "AppointmentEvent_appointmentId_createdAt_idx" ON "AppointmentEvent"("appointmentId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_carrierCompanyId_fkey" FOREIGN KEY ("carrierCompanyId") REFERENCES "CarrierCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarrierDriver" ADD CONSTRAINT "CarrierDriver_carrierCompanyId_fkey" FOREIGN KEY ("carrierCompanyId") REFERENCES "CarrierCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarrierTruck" ADD CONSTRAINT "CarrierTruck_carrierCompanyId_fkey" FOREIGN KEY ("carrierCompanyId") REFERENCES "CarrierCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperatingHours" ADD CONSTRAINT "OperatingHours_yardId_fkey" FOREIGN KEY ("yardId") REFERENCES "Yard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Closure" ADD CONSTRAINT "Closure_yardId_fkey" FOREIGN KEY ("yardId") REFERENCES "Yard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Closure" ADD CONSTRAINT "Closure_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_yardId_fkey" FOREIGN KEY ("yardId") REFERENCES "Yard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_carrierCompanyId_fkey" FOREIGN KEY ("carrierCompanyId") REFERENCES "CarrierCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentNote" ADD CONSTRAINT "AppointmentNote_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentNote" ADD CONSTRAINT "AppointmentNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────── Ograniczenia CHECK (Prisma nie wyraża ich w schemacie – dopisane ręcznie) ─────────
-- Druga linia obrony po walidacji zod: baza nie przyjmie niespójnych reguł ani awizacji.

ALTER TABLE "Yard"
  ADD CONSTRAINT "Yard_maxConcurrentTrucks_check" CHECK ("maxConcurrentTrucks" IS NULL OR "maxConcurrentTrucks" >= 1),
  ADD CONSTRAINT "Yard_baseHandlingMinutes_check" CHECK ("baseHandlingMinutes" >= 0),
  ADD CONSTRAINT "Yard_minutesPerVehicle_check" CHECK ("minutesPerVehicle" IS NULL OR "minutesPerVehicle" >= 0),
  ADD CONSTRAINT "Yard_slotGranularityMinutes_check" CHECK ("slotGranularityMinutes" BETWEEN 5 AND 240),
  ADD CONSTRAINT "Yard_maxVehiclesPerAppointment_check" CHECK ("maxVehiclesPerAppointment" >= 1),
  ADD CONSTRAINT "Yard_bookingHorizonDays_check" CHECK ("bookingHorizonDays" >= 1),
  ADD CONSTRAINT "Yard_nonNegativeRules_check" CHECK (
    "minLeadTimeHours" >= 0 AND "cancellationCutoffHours" >= 0 AND "lateToleranceMinutes" >= 0
    AND "noShowAfterMinutes" >= 0 AND "guestDataRetentionDays" >= 1
  );

ALTER TABLE "OperatingHours"
  ADD CONSTRAINT "OperatingHours_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "OperatingHours_window_check" CHECK (
    ("isClosed" AND "opensAtMinute" IS NULL AND "closesAtMinute" IS NULL)
    OR (NOT "isClosed" AND "opensAtMinute" >= 0 AND "closesAtMinute" <= 1440
        AND "opensAtMinute" < "closesAtMinute")
  );

ALTER TABLE "Closure"
  ADD CONSTRAINT "Closure_range_check" CHECK ("endsAt" > "startsAt");

ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_range_check" CHECK ("endAt" > "startAt"),
  ADD CONSTRAINT "Appointment_vehicleCount_check" CHECK ("vehicleCount" >= 1),
  ADD CONSTRAINT "Appointment_vins_check" CHECK (
    cardinality("vins") <= "vehicleCount"
    AND ("type" <> 'PICKUP' OR cardinality("vins") = "vehicleCount")
  );
