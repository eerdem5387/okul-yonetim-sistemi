-- Geçmiş etüt kayıtları: etüt saati bittiğinde öğrencinin programının anlık görüntüsü. Yalnızca yeni tablolar.

-- CreateEnum
CREATE TYPE "EtutHistoryKind" AS ENUM ('STUDY_GROUP', 'CLUB', 'EXAM');

-- CreateTable
CREATE TABLE "etut_history" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "kind" "EtutHistoryKind" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "topic" TEXT,
    "teacherId" TEXT,
    "teacherName" TEXT,
    "room" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "etut_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "etut_history_sync" (
    "id" TEXT NOT NULL,
    "syncedUntil" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "etut_history_sync_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "etut_history_studentId_date_idx" ON "etut_history"("studentId", "date");

-- CreateIndex
CREATE INDEX "etut_history_date_idx" ON "etut_history"("date");

-- CreateIndex
CREATE UNIQUE INDEX "etut_history_studentId_date_kind_sourceId_key" ON "etut_history"("studentId", "date", "kind", "sourceId");

-- AddForeignKey
ALTER TABLE "etut_history" ADD CONSTRAINT "etut_history_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
