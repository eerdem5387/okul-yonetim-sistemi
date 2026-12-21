-- DropIndex
DROP INDEX "derslikler_ad_key";

-- AlterTable
ALTER TABLE "derslikler" ADD COLUMN     "blokId" TEXT;

-- CreateTable
CREATE TABLE "derslik_bloklari" (
    "id" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "siraNo" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "derslik_bloklari_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "derslik_bloklari_ad_key" ON "derslik_bloklari"("ad");

-- CreateIndex
CREATE UNIQUE INDEX "derslikler_blokId_ad_key" ON "derslikler"("blokId", "ad");

-- AddForeignKey
ALTER TABLE "derslikler" ADD CONSTRAINT "derslikler_blokId_fkey" FOREIGN KEY ("blokId") REFERENCES "derslik_bloklari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

