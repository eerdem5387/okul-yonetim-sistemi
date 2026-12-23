-- Randevu sonucu (görüşme notu / gelmeme ya da iptal nedeni) ve devam görüşmesi
ALTER TABLE "renewal_appointments"
  ADD COLUMN "resultNote" TEXT,
  ADD COLUMN "resultAt" TIMESTAMP(3),
  ADD COLUMN "resultByName" TEXT,
  ADD COLUMN "previousId" TEXT;
CREATE INDEX "renewal_appointments_previousId_idx" ON "renewal_appointments"("previousId");

ALTER TABLE "staff_appointments"
  ADD COLUMN "studentId" TEXT,
  ADD COLUMN "resultNote" TEXT,
  ADD COLUMN "resultAt" TIMESTAMP(3),
  ADD COLUMN "resultByName" TEXT,
  ADD COLUMN "previousId" TEXT;
CREATE INDEX "staff_appointments_previousId_idx" ON "staff_appointments"("previousId");

-- Veli randevusunun sonucu Veli Görüşmeleri'ne de işlenir; bir randevu en fazla bir kayıt açar
ALTER TABLE "parent_meetings" ADD COLUMN "appointmentId" TEXT;
CREATE UNIQUE INDEX "parent_meetings_appointmentId_key" ON "parent_meetings"("appointmentId");
