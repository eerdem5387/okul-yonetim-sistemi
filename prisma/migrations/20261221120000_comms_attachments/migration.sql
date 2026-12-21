CREATE TABLE IF NOT EXISTS "comms_attachments" (
  "id" TEXT NOT NULL,
  "ownerType" TEXT,
  "ownerId" TEXT,
  "uploaderStaffId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "url" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comms_attachments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "comms_attachments_ownerType_ownerId_idx" ON "comms_attachments"("ownerType", "ownerId");
CREATE INDEX IF NOT EXISTS "comms_attachments_uploaderStaffId_ownerId_idx" ON "comms_attachments"("uploaderStaffId", "ownerId");
