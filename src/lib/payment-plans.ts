/** Yeni kayıt ve kayıt yenileme sözleşmelerindeki ödeme planı seçenekleri (ekrandaki sırayla) */
export const PAYMENT_PLANS = [
  "Ziraat Bank Kredi Kartı 10 Taksit",
  "İşbank Kredi Kartı 2+4 Taksit",
  "YAPIKREDİ KREDİ KARTI 3 TAKSİT",
  "AKBANK KREDİ KARTI 2 + 4 TAKSİT",
  "BONUS KREDİ KARTI 2 TAKSİT",
  "DİĞER KREDİ KARTLARI 2 TAKSİT",
  "İŞBANKASI OTS 3 TAKSİT",
  "VAKIFBANK OTS 3 TAKSİT",
  "AKBANK OTS 3 TAKSİT",
  "ZİRAAT OTS 4 TAKSİT",
] as const

/** Düzenleme ekranı: sözleşmede artık listede olmayan bir plan varsa kaybolmasın, sonda görünsün */
export function paymentPlansIncluding(current: string | null | undefined): string[] {
  const value = current?.trim()
  return value && !(PAYMENT_PLANS as readonly string[]).includes(value) ? [...PAYMENT_PLANS, value] : [...PAYMENT_PLANS]
}
