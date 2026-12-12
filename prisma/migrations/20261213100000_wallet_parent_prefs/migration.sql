-- Kartlı ödeme Faz 4: velinin çocuk başına cüzdan bildirim tercihleri. Yalnızca yeni tablo.

-- CreateTable
CREATE TABLE "wallet_parent_prefs" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "notifyTopUp" BOOLEAN NOT NULL DEFAULT true,
    "notifyEachSale" BOOLEAN NOT NULL DEFAULT false,
    "lowBalance" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_parent_prefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wallet_parent_prefs_walletId_idx" ON "wallet_parent_prefs"("walletId");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_parent_prefs_parentId_walletId_key" ON "wallet_parent_prefs"("parentId", "walletId");

-- AddForeignKey
ALTER TABLE "wallet_parent_prefs" ADD CONSTRAINT "wallet_parent_prefs_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "parents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_parent_prefs" ADD CONSTRAINT "wallet_parent_prefs_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

