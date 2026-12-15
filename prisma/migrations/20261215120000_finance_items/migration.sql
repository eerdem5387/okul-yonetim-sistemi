-- Muhasebe: talepte seçilen harcama kanalı (kalem) ve banka; gelirde seçilen gelir kalemi
ALTER TABLE "finance_expense_requests" ADD COLUMN IF NOT EXISTS "expenseItem" TEXT;
ALTER TABLE "finance_expense_requests" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "finance_cashbook_entries" ADD COLUMN IF NOT EXISTS "incomeItem" TEXT;
