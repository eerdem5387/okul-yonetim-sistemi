import { formatPhoneInput } from "@/lib/registration-form-validation"

/** Kayıt yenilemeden önce tamamlanması gereken anne ve baba bilgileri */
export const PARENT_INFO_GROUPS = [
  {
    title: "Anne",
    deceasedKey: "motherDeceased",
    fields: [
      { key: "motherName", label: "Anne adı soyadı", kind: "text" },
      { key: "motherTc", label: "Anne TC Kimlik No", kind: "tc" },
      { key: "motherPhone", label: "Anne telefonu", kind: "phone" },
      { key: "motherOccupation", label: "Anne mesleği", kind: "text" },
      { key: "motherAddress", label: "Anne adresi", kind: "text" },
    ],
  },
  {
    title: "Baba",
    deceasedKey: "fatherDeceased",
    fields: [
      { key: "fatherName", label: "Baba adı soyadı", kind: "text" },
      { key: "fatherTc", label: "Baba TC Kimlik No", kind: "tc" },
      { key: "fatherPhone", label: "Baba telefonu", kind: "phone" },
      { key: "fatherOccupation", label: "Baba mesleği", kind: "text" },
      { key: "fatherAddress", label: "Baba adresi", kind: "text" },
    ],
  },
] as const

export type ParentInfoKey = (typeof PARENT_INFO_GROUPS)[number]["fields"][number]["key"]
export type ParentDeceasedKey = (typeof PARENT_INFO_GROUPS)[number]["deceasedKey"]
/** Formun öğrenci kaydına yazdığı değerler */
export type ParentInfoValues = Record<ParentInfoKey, string> & Record<ParentDeceasedKey, boolean>
export type ParentInfo = Partial<Record<ParentInfoKey, string | null>> &
  Partial<Record<ParentDeceasedKey, boolean | null>> & { tcNumber?: string | null }

/** Boş bırakmamak için yazılmış metinler gerçek bilgi sayılmaz */
const FILLER = /^(bilgi yok|yok|bilinmiyor|belirtilmemiş|girilmemiş|boş)$/

/** Telefonu 10 haneye indirir: "0532…", "+90 532…", "90532…" */
export function normalizeParentPhone(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "")
  return formatPhoneInput(digits.length === 12 && digits.startsWith("90") ? digits.slice(2) : digits)
}

function isFilled(kind: "text" | "tc" | "phone", raw: string | null | undefined): boolean {
  const value = String(raw ?? "").trim()
  if (kind === "text") {
    return (value.match(/\p{L}/gu)?.length ?? 0) >= 2 && !FILLER.test(value.toLocaleLowerCase("tr-TR"))
  }
  const digits = kind === "phone" ? normalizeParentPhone(value) : value
  if (/^(\d)\1+$/.test(digits)) return false
  return kind === "tc" ? /^[1-9]\d{10}$/.test(digits) : /^[1-9]\d{9}$/.test(digits)
}

/** Eksik ya da geçersiz alanlar, ekrandaki sırayla; vefat eden velinin bilgileri istenmez */
export function missingParentInfo(student: ParentInfo): { key: ParentInfoKey; label: string }[] {
  const missing: { key: ParentInfoKey; label: string }[] = []
  for (const { fields, deceasedKey } of PARENT_INFO_GROUPS) {
    if (student[deceasedKey]) continue
    for (const { key, label, kind } of fields) {
      const value = student[key]
      // Öğrencinin ya da diğer velinin TC'si yazılmışsa gerçek değildir
      const copied =
        kind === "tc" &&
        (value?.trim() === student.tcNumber?.trim() || (key === "fatherTc" && !student.motherDeceased && value?.trim() === student.motherTc?.trim()))
      if (copied || !isFilled(kind, value)) missing.push({ key, label })
    }
  }
  return missing
}
