-- Optik forma öğrenci bilgisi basma: şablonlar, yazıcı profilleri, sınav baskı ayarları, baskı kayıtları
CREATE TABLE IF NOT EXISTS "optik_form_sablonlari" (
    "id" TEXT NOT NULL,
    "anahtar" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "aciklama" TEXT,
    "kagitGenislikMm" DOUBLE PRECISION NOT NULL DEFAULT 210,
    "kagitYukseklikMm" DOUBLE PRECISION NOT NULL DEFAULT 297,
    "taramaUrl" TEXT,
    "taramaEgimi" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "alanlar" JSONB NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "sistem" BOOLEAN NOT NULL DEFAULT false,
    "olusturan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "optik_form_sablonlari_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "optik_form_sablonlari_anahtar_key" ON "optik_form_sablonlari"("anahtar");

CREATE TABLE IF NOT EXISTS "optik_yazici_profilleri" (
    "id" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "kaydirmaXMm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "kaydirmaYMm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "olcekX" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "olcekY" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "optik_yazici_profilleri_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "optik_baski_ayarlari" (
    "id" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "donem" TEXT NOT NULL,
    "ayarlar" JSONB NOT NULL,
    "olusturan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "optik_baski_ayarlari_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "optik_baski_ayarlari_donem_idx" ON "optik_baski_ayarlari"("donem");

CREATE TABLE IF NOT EXISTS "optik_baski_kayitlari" (
    "id" TEXT NOT NULL,
    "ayarId" TEXT,
    "ayarAdi" TEXT NOT NULL,
    "donem" TEXT NOT NULL,
    "ogrenciSayisi" INTEGER NOT NULL,
    "ozet" JSONB NOT NULL,
    "basan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "optik_baski_kayitlari_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "optik_baski_kayitlari_donem_idx" ON "optik_baski_kayitlari"("donem");
