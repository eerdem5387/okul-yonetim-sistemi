-- Vefat eden anne/babanın bilgileri kayıt yenilemede zorunlu tutulmaz.
ALTER TABLE "students" ADD COLUMN "motherDeceased" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "fatherDeceased" BOOLEAN NOT NULL DEFAULT false;
