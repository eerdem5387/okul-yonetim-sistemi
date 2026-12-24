-- İlan edilen ücret ve öğrenci ücreti kaldırıldı; yerlerini feeMeb, feeTransfer ve feeCreditCard aldı.
-- Sözleşmelerin (renewals, new_registrations) içindeki tutarlar etkilenmez.
ALTER TABLE "students" DROP COLUMN "announcedTuitionFee";
ALTER TABLE "students" DROP COLUMN "studentTuitionFee";
