-- "Randevularım" modülü
CREATE TYPE "StaffAppointmentCategory" AS ENUM ('ADAY', 'TEKLIF', 'VELI');

ALTER TABLE "renewal_appointments" ADD COLUMN "hostId" TEXT;
CREATE INDEX "renewal_appointments_hostId_appointmentAt_idx" ON "renewal_appointments"("hostId", "appointmentAt");

CREATE TABLE "staff_appointments" (
    "id" TEXT NOT NULL,
    "category" "StaffAppointmentCategory" NOT NULL,
    "hostId" TEXT NOT NULL,
    "hostName" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "grade" TEXT,
    "parentName" TEXT NOT NULL,
    "parentPhone" TEXT,
    "appointmentAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "status" "RenewalAppointmentStatus" NOT NULL DEFAULT 'PLANLANDI',
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_appointments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "staff_appointments_hostId_appointmentAt_idx" ON "staff_appointments"("hostId", "appointmentAt");
CREATE INDEX "staff_appointments_appointmentAt_idx" ON "staff_appointments"("appointmentAt");
