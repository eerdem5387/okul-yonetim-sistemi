import { FIXED_CONTRACT_FEES } from "@/lib/contract-fixed-fees"
import { feeForMethod, parsePaymentMethod } from "@/lib/payment-method"
import { feeToNumber, normalizeTuitionFee, type FeeQuote } from "@/lib/students/fee-quote"

/**
 * Sözleşmedeki tutarları yalnızca kurucu ve sistem yöneticisi değiştirebilir (bkz. students/tuition-access).
 * Diğer personelde tutarlar öğrenci profilinden (yeni sözleşme) ya da kayıtlı sözleşmeden (düzenleme) alınır:
 * MEB'in belirlediği ücret ile velinin seçtiği ödeme şeklinin (havale / kredi kartı) ücreti.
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

function withValidMethod(data: Data): Data {
  const method = parsePaymentMethod(data.paymentMethod)
  const next = { ...data }
  if (method) next.paymentMethod = method
  else delete next.paymentMethod
  return next
}

function sumOf(data: Data, side: "announced" | "student"): string {
  return String(
    ["TuitionFee", "ClothingFee", "CourseFee", "StudyHallFee", "StationeryFee"].reduce(
      (sum, name) => sum + (feeToNumber(data[`${side}${name}`]) ?? 0),
      0
    )
  )
}

const missingFee = (label: string): Result => ({
  ok: false,
  status: 400,
  error: `Bu öğrencinin ${label} girilmemiş. Kurucu veya sistem yöneticisi öğrenci profilinden ücreti yazdıktan sonra devam edebilirsiniz.`,
})

export function applyFeeLockOnCreate(incoming: Data, student: FeeQuote, canEditFees: boolean): Result {
  if (canEditFees) return { ok: true, data: withPlainTuition(withValidMethod(incoming)) }

  const method = parsePaymentMethod(incoming.paymentMethod)
  if (!method) {
    return {
      ok: false,
      status: 400,
      error:
        "Kayıt yenilemede velinin ödeme şekli (Havale veya Kredi Kartı) seçilmelidir. Mobil uygulamadaysanız bu işlemi web sitesinden yapın.",
    }
  }
  const announced = normalizeTuitionFee(student.feeMeb)
  if (!announced) return missingFee("MEB'in belirlediği ücreti")
  const tuition = normalizeTuitionFee(feeForMethod(student, method))
  if (!tuition) return missingFee(method === "Havale" ? "havale ücreti" : "kredi kartı ücreti")

  if (changed(incoming.announcedTuitionFee, announced) || changed(incoming.studentTuitionFee, tuition)) {
    return {
      ok: false,
      status: 403,
      error:
        "Sözleşmedeki ücret, öğrenci profilindeki ücretle aynı değil. Ücretleri yalnızca kurucu ve sistem yöneticisi değiştirebilir. Öğrenciyi yeniden seçip tekrar deneyin.",
    }
  }

  const data: Data = {
    ...incoming,
    ...FIXED_CONTRACT_FEES,
    paymentMethod: method,
    announcedTuitionFee: announced,
    studentTuitionFee: tuition,
  }
  delete data.announcedStationeryFee
  delete data.studentStationeryFee
  delete data.installments
  // Toplam gönderilmişse o da kilitli tutarlardan hesaplanır
  for (const side of ["announced", "student"] as const) {
    data[`${side}Total`] = isBlank(incoming[`${side}Total`]) ? "" : sumOf(data, side)
  }
  return { ok: true, data }
}

/** `openPeriod`: sözleşme açık kayıt yenileme döneminin mi? Ödeme şekli yalnızca o dönemde değiştirilebilir. */
export function applyFeeLockOnUpdate(
  stored: Data,
  incoming: Data,
  canEditFees: boolean,
  student: FeeQuote,
  openPeriod: boolean
): Result {
  if (canEditFees) return { ok: true, data: withPlainTuition(withValidMethod(incoming)) }

  const data = withStoredFees(stored, incoming)
  if ("paymentMethod" in stored) data.paymentMethod = stored.paymentMethod
  else delete data.paymentMethod

  const method = parsePaymentMethod(incoming.paymentMethod)
  if (method && method !== stored.paymentMethod) {
    if (!openPeriod) {
      return { ok: false, status: 403, error: "Geçmiş dönemin sözleşmesinde ödeme şekli değiştirilemez." }
    }
    const tuition = normalizeTuitionFee(feeForMethod(student, method))
    if (!tuition) return missingFee(method === "Havale" ? "havale ücreti" : "kredi kartı ücreti")
    data.paymentMethod = method
    data.studentTuitionFee = tuition
    if (!isBlank(stored.studentTotal)) data.studentTotal = sumOf(data, "student")
  }
  if (changed(incoming.announcedTuitionFee, data.announcedTuitionFee) || changed(incoming.studentTuitionFee, data.studentTuitionFee)) {
    return { ok: false, status: 403, error: "Sözleşmedeki ücretleri yalnızca kurucu ve sistem yöneticisi değiştirebilir." }
  }
  return { ok: true, data }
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
