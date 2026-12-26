-- Kitap bilgisi yeni döneme geçerken önceki dönemde kitabın alındığı bilgisi burada saklanır.
ALTER TABLE "students" ADD COLUMN "bookReceivedPeriods" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
