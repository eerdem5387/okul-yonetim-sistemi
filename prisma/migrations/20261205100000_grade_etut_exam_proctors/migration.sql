-- Deneme saatlerine öğretmen (gözetmen) ve derslik ataması
CREATE TABLE IF NOT EXISTS "grade_etut_exam_proctors" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "room" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "grade_etut_exam_proctors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "grade_etut_exam_proctors_examId_teacherId_key" ON "grade_etut_exam_proctors"("examId", "teacherId");
CREATE INDEX IF NOT EXISTS "grade_etut_exam_proctors_teacherId_idx" ON "grade_etut_exam_proctors"("teacherId");

DO $$ BEGIN
  ALTER TABLE "grade_etut_exam_proctors" ADD CONSTRAINT "grade_etut_exam_proctors_examId_fkey" FOREIGN KEY ("examId") REFERENCES "grade_etut_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "grade_etut_exam_proctors" ADD CONSTRAINT "grade_etut_exam_proctors_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
