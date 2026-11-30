CREATE TABLE IF NOT EXISTS "login_throttles" (
  "key" TEXT NOT NULL,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "login_throttles_pkey" PRIMARY KEY ("key")
);
