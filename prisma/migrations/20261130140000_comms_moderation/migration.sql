CREATE TABLE IF NOT EXISTS "comms_blocks" (
  "id" TEXT NOT NULL,
  "blockerKey" TEXT NOT NULL,
  "blockedKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comms_blocks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "comms_blocks_blockerKey_blockedKey_key" ON "comms_blocks"("blockerKey", "blockedKey");
CREATE INDEX IF NOT EXISTS "comms_blocks_blockedKey_idx" ON "comms_blocks"("blockedKey");

CREATE TABLE IF NOT EXISTS "comms_reports" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "classGroupId" TEXT NOT NULL,
  "groupTitle" TEXT NOT NULL,
  "reporterKey" TEXT NOT NULL,
  "reporterName" TEXT NOT NULL,
  "senderKey" TEXT,
  "senderName" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "messageBody" TEXT NOT NULL,
  "attachmentUrl" TEXT,
  "attachmentName" TEXT,
  "outcome" TEXT,
  "resolvedByName" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comms_reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "comms_reports_messageId_reporterKey_key" ON "comms_reports"("messageId", "reporterKey");
CREATE INDEX IF NOT EXISTS "comms_reports_resolvedAt_createdAt_idx" ON "comms_reports"("resolvedAt", "createdAt");
