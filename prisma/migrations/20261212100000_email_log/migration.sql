CREATE TABLE "email_logs" (
    "id" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "toStaffId" TEXT,
    "subject" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "relatedId" TEXT,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "messageId" TEXT,
    "response" TEXT,
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "email_logs_relatedId_idx" ON "email_logs"("relatedId");
CREATE INDEX "email_logs_status_createdAt_idx" ON "email_logs"("status", "createdAt");
CREATE INDEX "email_logs_createdAt_idx" ON "email_logs"("createdAt");
