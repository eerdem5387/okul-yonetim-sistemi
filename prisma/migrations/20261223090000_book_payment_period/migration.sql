-- Kitap bilgisi artık kayıt yenileme dönemine bağlıdır: yeni dönem açılınca herkes "Almadı" görünür.
ALTER TABLE "students" ADD COLUMN "bookPaymentPeriodLabel" TEXT;

-- Bugüne kadarki işaretler aktif akademik yıla aittir (silinmez, o döneme bağlanır).
UPDATE "students" SET "bookPaymentPeriodLabel" = y.label
FROM (
  SELECT regexp_replace("name", '^.*?(\d{4})\s*[-/–]\s*(\d{4}).*$', '\1-\2') AS label
  FROM "academic_years"
  WHERE "isActive" = true AND "parentActiveYearId" IS NULL AND "name" ~ '\d{4}\s*[-/–]\s*\d{4}'
  LIMIT 1
) y
WHERE "bookPaymentPaid" IS NOT NULL;
