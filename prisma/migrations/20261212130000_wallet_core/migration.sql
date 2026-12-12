-- Kartlı ödeme (cüzdan) çekirdeği: yalnızca yeni tablolar; mevcut tablolarda değişiklik yok.

-- CreateEnum
CREATE TYPE "WalletStatus" AS ENUM ('ACTIVE', 'FROZEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "WalletEntryType" AS ENUM ('OPENING', 'TOPUP', 'TOPUP_VOID', 'SALE', 'SALE_VOID', 'ADJUST', 'REFUND', 'TRANSFER_IN', 'TRANSFER_OUT');

-- CreateEnum
CREATE TYPE "WalletChannel" AS ENUM ('VPOS', 'CASH', 'BANK_TRANSFER', 'CARD_TERMINAL', 'OTHER', 'MIGRATION');

-- CreateEnum
CREATE TYPE "CardStatus" AS ENUM ('ACTIVE', 'LOST', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('COMPLETED', 'VOIDED');

-- CreateEnum
CREATE TYPE "TopUpStatus" AS ENUM ('AWAITING_APPROVAL', 'PENDING', 'COMPLETED', 'VOIDED', 'FAILED');

-- CreateTable
CREATE TABLE "wallets" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "WalletStatus" NOT NULL DEFAULT 'ACTIVE',
    "paymentCode" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_entries" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "type" "WalletEntryType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "channel" "WalletChannel",
    "salePointId" TEXT,
    "saleId" TEXT,
    "topUpId" TEXT,
    "reversesId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "actorId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorName" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_cards" (
    "id" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "CardStatus" NOT NULL DEFAULT 'ACTIVE',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT,
    "blockedAt" TIMESTAMP(3),
    "blockedById" TEXT,
    "blockReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_points" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sale_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_terminals" (
    "id" TEXT NOT NULL,
    "salePointId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deviceKeyHash" TEXT,
    "pairingCodeHash" TEXT,
    "pairingExpiresAt" TIMESTAMP(3),
    "pairedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "appVersion" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_terminals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_product_categories" (
    "id" TEXT NOT NULL,
    "salePointId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_products" (
    "id" TEXT NOT NULL,
    "salePointId" TEXT NOT NULL,
    "categoryId" TEXT,
    "name" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "barcode" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_sales" (
    "id" TEXT NOT NULL,
    "salePointId" TEXT NOT NULL,
    "terminalId" TEXT,
    "walletId" TEXT NOT NULL,
    "cardId" TEXT,
    "cashierId" TEXT,
    "total" DECIMAL(12,2) NOT NULL,
    "status" "SaleStatus" NOT NULL DEFAULT 'COMPLETED',
    "offline" BOOLEAN NOT NULL DEFAULT false,
    "clientSaleId" TEXT NOT NULL,
    "soldAt" TIMESTAMP(3) NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "wallet_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_sale_items" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT,
    "nameSnapshot" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 0,

    CONSTRAINT "wallet_sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_spending_limits" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "salePointId" TEXT,
    "dailyAmount" DECIMAL(12,2) NOT NULL,
    "setByParentId" TEXT,
    "setByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_spending_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_topups" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "channel" "WalletChannel" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "TopUpStatus" NOT NULL,
    "receiptNo" SERIAL NOT NULL,
    "documentNo" TEXT,
    "transactionDate" TIMESTAMP(3),
    "note" TEXT,
    "batchId" TEXT,
    "idempotencyKey" TEXT,
    "vposOrderId" TEXT,
    "vposAuthCode" TEXT,
    "vposResponse" JSONB,
    "parentId" TEXT,
    "staffId" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_topups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_cash_sessions" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3),
    "expectedCash" DECIMAL(12,2),
    "countedCash" DECIMAL(12,2),
    "difference" DECIMAL(12,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_cash_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wallets_studentId_key" ON "wallets"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_paymentCode_key" ON "wallets"("paymentCode");

-- CreateIndex
CREATE INDEX "wallets_status_idx" ON "wallets"("status");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_entries_reversesId_key" ON "wallet_entries"("reversesId");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_entries_idempotencyKey_key" ON "wallet_entries"("idempotencyKey");

-- CreateIndex
CREATE INDEX "wallet_entries_walletId_createdAt_idx" ON "wallet_entries"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "wallet_entries_salePointId_createdAt_idx" ON "wallet_entries"("salePointId", "createdAt");

-- CreateIndex
CREATE INDEX "wallet_entries_type_createdAt_idx" ON "wallet_entries"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_cards_uid_key" ON "wallet_cards"("uid");

-- CreateIndex
CREATE INDEX "wallet_cards_studentId_idx" ON "wallet_cards"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "sale_points_code_key" ON "sale_points"("code");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_terminals_deviceKeyHash_key" ON "wallet_terminals"("deviceKeyHash");

-- CreateIndex
CREATE INDEX "wallet_terminals_salePointId_idx" ON "wallet_terminals"("salePointId");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_product_categories_salePointId_name_key" ON "wallet_product_categories"("salePointId", "name");

-- CreateIndex
CREATE INDEX "wallet_products_salePointId_isActive_idx" ON "wallet_products"("salePointId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_products_salePointId_barcode_key" ON "wallet_products"("salePointId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_sales_clientSaleId_key" ON "wallet_sales"("clientSaleId");

-- CreateIndex
CREATE INDEX "wallet_sales_walletId_soldAt_idx" ON "wallet_sales"("walletId", "soldAt");

-- CreateIndex
CREATE INDEX "wallet_sales_salePointId_soldAt_idx" ON "wallet_sales"("salePointId", "soldAt");

-- CreateIndex
CREATE INDEX "wallet_sale_items_saleId_idx" ON "wallet_sale_items"("saleId");

-- CreateIndex
CREATE INDEX "wallet_sale_items_productId_idx" ON "wallet_sale_items"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_spending_limits_walletId_salePointId_key" ON "wallet_spending_limits"("walletId", "salePointId");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_topups_receiptNo_key" ON "wallet_topups"("receiptNo");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_topups_idempotencyKey_key" ON "wallet_topups"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_topups_vposOrderId_key" ON "wallet_topups"("vposOrderId");

-- CreateIndex
CREATE INDEX "wallet_topups_walletId_createdAt_idx" ON "wallet_topups"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "wallet_topups_status_createdAt_idx" ON "wallet_topups"("status", "createdAt");

-- CreateIndex
CREATE INDEX "wallet_topups_channel_documentNo_idx" ON "wallet_topups"("channel", "documentNo");

-- CreateIndex
CREATE INDEX "wallet_topups_batchId_idx" ON "wallet_topups"("batchId");

-- CreateIndex
CREATE INDEX "wallet_topups_staffId_createdAt_idx" ON "wallet_topups"("staffId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_cash_sessions_staffId_date_key" ON "wallet_cash_sessions"("staffId", "date");

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "wallet_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_topUpId_fkey" FOREIGN KEY ("topUpId") REFERENCES "wallet_topups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "wallet_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_cards" ADD CONSTRAINT "wallet_cards_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_terminals" ADD CONSTRAINT "wallet_terminals_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_product_categories" ADD CONSTRAINT "wallet_product_categories_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_products" ADD CONSTRAINT "wallet_products_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_products" ADD CONSTRAINT "wallet_products_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "wallet_product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sales" ADD CONSTRAINT "wallet_sales_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sales" ADD CONSTRAINT "wallet_sales_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "wallet_terminals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sales" ADD CONSTRAINT "wallet_sales_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sales" ADD CONSTRAINT "wallet_sales_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "wallet_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sale_items" ADD CONSTRAINT "wallet_sale_items_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "wallet_sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_sale_items" ADD CONSTRAINT "wallet_sale_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "wallet_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_spending_limits" ADD CONSTRAINT "wallet_spending_limits_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_spending_limits" ADD CONSTRAINT "wallet_spending_limits_salePointId_fkey" FOREIGN KEY ("salePointId") REFERENCES "sale_points"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_topups" ADD CONSTRAINT "wallet_topups_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Toplam günlük limit (salePointId boş) cüzdan başına tek satır olmalı; NULL'lar benzersiz
-- indekste birbirinden farklı sayıldığı için ayrıca kısmi indeks gerekir.
CREATE UNIQUE INDEX "wallet_spending_limits_total_key" ON "wallet_spending_limits"("walletId") WHERE "salePointId" IS NULL;

-- Tutar kuralları
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_amount_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "wallet_topups" ADD CONSTRAINT "wallet_topups_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "wallet_sales" ADD CONSTRAINT "wallet_sales_total_nonnegative" CHECK ("total" >= 0);
ALTER TABLE "wallet_sale_items" ADD CONSTRAINT "wallet_sale_items_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "wallet_sale_items" ADD CONSTRAINT "wallet_sale_items_unit_price_nonnegative" CHECK ("unitPrice" >= 0);
ALTER TABLE "wallet_products" ADD CONSTRAINT "wallet_products_price_nonnegative" CHECK ("price" >= 0);
ALTER TABLE "wallet_spending_limits" ADD CONSTRAINT "wallet_spending_limits_amount_nonnegative" CHECK ("dailyAmount" >= 0);

-- Hareket defteri değişmez: satırlar yalnızca eklenir. Düzeltme ters kayıtla yapılır.
CREATE OR REPLACE FUNCTION "wallet_entries_immutable"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'wallet_entries satırları değiştirilemez veya silinemez (ters kayıt kullanın)';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "wallet_entries_no_update_delete"
  BEFORE UPDATE OR DELETE ON "wallet_entries"
  FOR EACH ROW EXECUTE FUNCTION "wallet_entries_immutable"();

-- Üç harcama alanı
INSERT INTO "sale_points" ("id", "code", "name", "isActive", "sortOrder", "createdAt", "updatedAt") VALUES
  ('sp_kantin', 'KANTIN', 'Kantin', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sp_kafeterya', 'KAFETERYA', 'Kafeterya', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sp_oyun_salonu', 'OYUN_SALONU', 'Oyun Salonu', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
