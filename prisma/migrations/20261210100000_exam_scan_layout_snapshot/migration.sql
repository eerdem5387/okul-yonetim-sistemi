-- Okutmaya açılan sınavın optik şablon düzeninin sabit kopyası
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "scanLayoutSnapshot" JSONB;
