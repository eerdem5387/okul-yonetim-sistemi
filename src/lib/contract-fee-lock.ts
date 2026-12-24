import { FIXED_CONTRACT_FEES } from "@/lib/contract-fixed-fees"
import { feeToNumber, normalizeTuitionFee } from "@/lib/students/fee-quote"

/**
 * Sözleşmedeki tutarları yalnızca kurucu ve sistem yöneticisi değiştirebilir (bkz. students/tuition-access).
 * Diğer personelde tutarlar öğrenci profilinden (yeni sözleşme) ya da kayıtlı sözleşmeden (düzenleme) alınır.
 */
const TUITION_KEYS = ["announcedTuitionFee", "studentTuitionFee"] as const

const CONTRACT_FEE_KEYS = [
  ...TUITION_KEYS,
  ...(Object.keys(FIXED_CONTRACT_FEES) as (keyof typeof FIXED_CONTRACT_FEES)[]),
  "announcedStationeryFee",
  "studentStationeryFee",
  "announcedTotal",
  "studentTotal",
  "installments",
] as const

type Data = Record<string, unknown>
type Result = { ok: true; data: Data } | { ok: false; status: number; error: string }

const isBlank = (v: unknown) => v === undefined || v === null || String(v).trim() === ""
/** Gönderilen tutar kayıtlı olandan farklı mı? Hiç gönderilmediyse fark sayılmaz. */
const changed = (sent: unknown, stored: unknown) => !isBlank(sent) && feeToNumber(sent) !== feeToNumber(stored)

/** "425.000" yazılan öğrenim ücreti 425 olarak okunmasın */
function withPlainTuition(data: Data): Data {
  const next = { ...data }
  for (const key of TUITION_KEYS) {
    if (!isBlank(next[key])) next[key] = normalizeTuitionFee(next[key]) ?? next[key]
  }
  return next
}

export function applyFeeLockOnCreate(
  incoming: Data,
  student: { announcedTuitionFee: string | null; studentTuitionFee: string | null },
  canEditFees: boolean
): Result {
  if (canEditFees) return { ok: true, data: withPlainTuition(incoming) }

  if (TUITION_KEYS.some((key) => feeToNumber(student[key]) === null)) {
    return {
      ok: false,
      status: 400,
      error:
        "Bu öğrencinin öğrenim ücreti girilmemiş. Kurucu veya sistem yöneticisi, öğrenci profilinde “İlan edilen ücret” ve “Öğrenci ücreti” alanlarını doldurduktan sonra sözleşme yapılabilir.",
    }
  }
  if (TUITION_KEYS.some((key) => changed(incoming[key], student[key]))) {
    return {
      ok: false,
      status: 403,
      error:
        "Sözleşmedeki ücret, öğrenci profilindeki ücretle aynı değil. Ücretleri yalnızca kurucu ve sistem yöneticisi değiştirebilir. Öğrenciyi yeniden seçip tekrar deneyin.",
    }
  }

  const data: Data = { ...incoming, ...FIXED_CONTRACT_FEES }
  delete data.announcedStationeryFee
  delete data.studentStationeryFee
  delete data.installments
  for (const key of TUITION_KEYS) data[key] = normalizeTuitionFee(student[key])
  // Toplam gönderen (mobil) sürümlerde toplam da kilitli tutarlardan hesaplanır
  for (const side of ["announced", "student"] as const) {
    const total = ["TuitionFee", "ClothingFee", "CourseFee", "StudyHallFee"].reduce(
      (sum, name) => sum + (feeToNumber(data[`${side}${name}`]) ?? 0),
      0
    )
    data[`${side}Total`] = isBlank(incoming[`${side}Total`]) ? "" : String(total)
  }
  return { ok: true, data }
}

export function applyFeeLockOnUpdate(stored: Data, incoming: Data, canEditFees: boolean): Result {
  if (canEditFees) return { ok: true, data: withPlainTuition(incoming) }
  if (TUITION_KEYS.some((key) => changed(incoming[key], stored[key]))) {
    return { ok: false, status: 403, error: "Sözleşmedeki ücretleri yalnızca kurucu ve sistem yöneticisi değiştirebilir." }
  }
  return { ok: true, data: withStoredFees(stored, incoming) }
}

/** Tutarların tamamını kayıtlı sözleşmeden alır (PDF de böylece ekrandan gelen tutarı basmaz) */
export function withStoredFees(stored: Data, incoming: Data): Data {
  const data = { ...incoming }
  for (const key of CONTRACT_FEE_KEYS) {
    if (key in stored) data[key] = stored[key]
    else delete data[key]
  }
  return data
}
