-- CreateTable
CREATE TABLE "derslikler" (
    "id" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "kat" TEXT NOT NULL DEFAULT '',
    "tur" TEXT NOT NULL DEFAULT 'DERSLIK',
    "kontenjan" INTEGER NOT NULL,
    "sinavKontenjan" INTEGER NOT NULL,
    "siraNo" INTEGER NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "notlar" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "derslikler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bursluluk_sinav_salonlari" (
    "id" TEXT NOT NULL,
    "donem" TEXT NOT NULL,
    "oturumKey" TEXT NOT NULL,
    "derslikId" TEXT NOT NULL,
    "kontenjan" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bursluluk_sinav_salonlari_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bursluluk_yerlestirmeleri" (
    "id" TEXT NOT NULL,
    "basvuruId" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "sira" INTEGER NOT NULL,
    "sabit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bursluluk_yerlestirmeleri_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bursluluk_gozetmenleri" (
    "id" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "yayinTarihi" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bursluluk_gozetmenleri_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "derslikler_ad_key" ON "derslikler"("ad");

-- CreateIndex
CREATE INDEX "derslikler_aktif_siraNo_idx" ON "derslikler"("aktif", "siraNo");

-- CreateIndex
CREATE INDEX "bursluluk_sinav_salonlari_derslikId_idx" ON "bursluluk_sinav_salonlari"("derslikId");

-- CreateIndex
CREATE UNIQUE INDEX "bursluluk_sinav_salonlari_donem_oturumKey_derslikId_key" ON "bursluluk_sinav_salonlari"("donem", "oturumKey", "derslikId");

-- CreateIndex
CREATE UNIQUE INDEX "bursluluk_yerlestirmeleri_basvuruId_key" ON "bursluluk_yerlestirmeleri"("basvuruId");

-- CreateIndex
CREATE UNIQUE INDEX "bursluluk_yerlestirmeleri_salonId_sira_key" ON "bursluluk_yerlestirmeleri"("salonId", "sira");

-- CreateIndex
CREATE INDEX "bursluluk_gozetmenleri_staffId_idx" ON "bursluluk_gozetmenleri"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "bursluluk_gozetmenleri_salonId_staffId_key" ON "bursluluk_gozetmenleri"("salonId", "staffId");

-- AddForeignKey
ALTER TABLE "bursluluk_sinav_salonlari" ADD CONSTRAINT "bursluluk_sinav_salonlari_derslikId_fkey" FOREIGN KEY ("derslikId") REFERENCES "derslikler"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bursluluk_yerlestirmeleri" ADD CONSTRAINT "bursluluk_yerlestirmeleri_basvuruId_fkey" FOREIGN KEY ("basvuruId") REFERENCES "basvurular"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bursluluk_yerlestirmeleri" ADD CONSTRAINT "bursluluk_yerlestirmeleri_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "bursluluk_sinav_salonlari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bursluluk_gozetmenleri" ADD CONSTRAINT "bursluluk_gozetmenleri_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "bursluluk_sinav_salonlari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bursluluk_gozetmenleri" ADD CONSTRAINT "bursluluk_gozetmenleri_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

