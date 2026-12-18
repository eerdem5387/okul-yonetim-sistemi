/**
 * Geç girilen yoklama: ders bitişinden bu kadar dakika sonra ilk kez kaydedilen yoklama
 * yönetim raporlarında "geç girildi" olarak işaretlenir. Öğretmen yine de yoklamayı alabilir.
 */
export const LATE_ENTRY_GRACE_MIN = 30

/** Türkiye sabit UTC+3 (2016'dan beri yaz saati yok) */
const TR_OFFSET = "+03:00"

/** "YYYY-MM-DD" + "HH:MM" (İstanbul) → epoch ms; geçersizse NaN */
export function sessionEndMs(date: string, endTime: string): number {
  return Date.parse(`${date}T${endTime.padStart(5, "0")}:00${TR_OFFSET}`)
}

/** Yoklama ilk kaydedildiği an ders bitişinden tolerans süresinden sonra mı? */
export function isLateEntry(date: string, endTime: string, enteredAt: Date | string | number): boolean {
  const end = sessionEndMs(date, endTime)
  if (Number.isNaN(end)) return false
  return new Date(enteredAt).getTime() > end + LATE_ENTRY_GRACE_MIN * 60_000
}
