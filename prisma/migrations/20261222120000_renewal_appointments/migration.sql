-- CreateEnum
CREATE TYPE "RenewalAppointmentStatus" AS ENUM ('PLANLANDI', 'GELDI', 'GELMEDI', 'IPTAL');

-- CreateTable
CREATE TABLE "renewal_appointments" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "periodLabel" TEXT NOT NULL,
    "parentRelation" TEXT NOT NULL,
    "parentName" TEXT NOT NULL,
    "parentPhone" TEXT,
    "appointmentAt" TIMESTAMP(3) NOT NULL,
    "meetWith" TEXT,
    "note" TEXT,
    "status" "RenewalAppointmentStatus" NOT NULL DEFAULT 'PLANLANDI',
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "renewal_appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "renewal_appointments_periodLabel_appointmentAt_idx" ON "renewal_appointments"("periodLabel", "appointmentAt");

-- CreateIndex
CREATE INDEX "renewal_appointments_studentId_periodLabel_idx" ON "renewal_appointments"("studentId", "periodLabel");

-- AddForeignKey
ALTER TABLE "renewal_appointments" ADD CONSTRAINT "renewal_appointments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

