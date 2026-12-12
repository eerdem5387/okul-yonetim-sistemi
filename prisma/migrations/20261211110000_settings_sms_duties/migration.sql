-- Sorumluluk hatırlatmaları için bildirim türü
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SORUMLULUK';

-- Okul geneli ayarlar
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- SMS kayıtları
CREATE TABLE "sms_logs" (
    "id" TEXT NOT NULL,
    "phoneMasked" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerRef" TEXT,
    "error" TEXT,
    "relatedId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sms_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sms_logs_createdAt_idx" ON "sms_logs"("createdAt");
CREATE INDEX "sms_logs_purpose_idx" ON "sms_logs"("purpose");

-- Sorumluluk takibi
CREATE TABLE "duty_snapshots" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "expected" INTEGER NOT NULL,
    "done" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "missing" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "duty_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "duty_snapshots_staffId_rule_day_key" ON "duty_snapshots"("staffId", "rule", "day");
CREATE INDEX "duty_snapshots_day_idx" ON "duty_snapshots"("day");
CREATE INDEX "duty_snapshots_rule_day_idx" ON "duty_snapshots"("rule", "day");
ALTER TABLE "duty_snapshots" ADD CONSTRAINT "duty_snapshots_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "duty_reminders" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "duty_reminders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "duty_reminders_staffId_rule_itemKey_level_key" ON "duty_reminders"("staffId", "rule", "itemKey", "level");
CREATE INDEX "duty_reminders_sentAt_idx" ON "duty_reminders"("sentAt");
ALTER TABLE "duty_reminders" ADD CONSTRAINT "duty_reminders_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
