ALTER TABLE "basvurular" ADD COLUMN IF NOT EXISTS "duzenlenmeTarihi" TIMESTAMP(3);
ALTER TABLE "basvurular" ADD COLUMN IF NOT EXISTS "duzenleyen" TEXT;
