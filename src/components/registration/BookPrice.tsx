import { formatFixedFeeDisplay } from "@/lib/contract-fixed-fees"

/** Kitap fiyatı (TL): bütün sınıflarda ve aylarda aynı. Mobilde: kayit-yeni/lib/constants.ts → BOOK_PRICE */
const BOOK_PRICE = "64000"

/** Kayıt formlarında veliye söylenecek kitap fiyatı; sözleşme toplamına eklenmez */
export function BookPrice() {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border bg-gray-50 p-4">
      <p className="font-semibold text-gray-700">Kitap Ücreti</p>
      <p className="whitespace-nowrap text-lg font-bold tabular-nums text-gray-900">{formatFixedFeeDisplay(BOOK_PRICE)} ₺</p>
    </div>
  )
}
