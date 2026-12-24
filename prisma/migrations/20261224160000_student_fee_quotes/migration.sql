-- Kayıt yenilemede veliye gösterilen üç ücret (yalnızca yeni, boş sütunlar)
ALTER TABLE "students" ADD COLUMN "feeMeb" TEXT;
ALTER TABLE "students" ADD COLUMN "feeTransfer" TEXT;
ALTER TABLE "students" ADD COLUMN "feeCreditCard" TEXT;
