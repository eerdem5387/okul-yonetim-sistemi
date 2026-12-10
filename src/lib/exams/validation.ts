import type { Exam, ExamQuestion, ExamScanTemplate, ExamSection } from "@prisma/client"
import type { ExamReadinessCheck } from "./types"
import { alternateVariants, isBaseVariant, normalizeBookletVariant } from "./scoring"

type ExamWithRelations = Exam & {
  sections: ExamSection[]
  questions: ExamQuestion[]
  scanTemplate: ExamScanTemplate | null
}

export function evaluateExamReadiness(exam: ExamWithRelations): ExamReadinessCheck {
  const issues: string[] = []
  const warnings: string[] = []
  // A / kitapçıksız sorular asıl soru listesidir; B vb. yalnızca ayrı cevap anahtarı taşır.
  const baseQuestions = exam.questions.filter((q) => isBaseVariant(q.bookletVariant))
  const altQuestions = exam.questions.filter((q) => !isBaseVariant(q.bookletVariant))
  const sectionCount = exam.sections.length
  const questionCount = baseQuestions.length
  const questionsWithOutcome = baseQuestions.filter((q) => q.outcomeId).length
  const questionsWithKey = baseQuestions.filter((q) => q.correctAnswer).length
  const templateQuestionCount = exam.scanTemplate?.questionCount ?? null

  if (sectionCount === 0) issues.push("En az bir ders/bölüm tanımlanmalı.")
  if (questionCount === 0) issues.push("En az bir soru tanımlanmalı.")
  if (questionsWithKey < questionCount) {
    issues.push(`${questionCount - questionsWithKey} soruda cevap anahtarı eksik.`)
  }
  for (const variant of alternateVariants(altQuestions)) {
    const rows = altQuestions.filter((q) => normalizeBookletVariant(q.bookletVariant) === variant)
    const missing = rows.filter((q) => !q.correctAnswer).length
    if (missing > 0) issues.push(`${variant} kitapçığında ${missing} soruda cevap anahtarı eksik.`)
  }
  if (!exam.scanTemplateId && !exam.templateId) {
    issues.push("Optik form şablonu seçilmeli.")
  }
  if (templateQuestionCount != null && templateQuestionCount !== questionCount) {
    issues.push(
      `Optik formdaki soru sayısı (${templateQuestionCount}) ile tanımlı soru sayısı (${questionCount}) uyuşmuyor.`
    )
  }
  if (questionsWithOutcome < questionCount && questionCount > 0) {
    warnings.push(
      questionsWithOutcome === 0
        ? "Kazanım girilmedi: netler hesaplanır, kazanım analizi yapılmaz."
        : `${questionCount - questionsWithOutcome} soruda kazanım yok: bu sorular kazanım analizine girmez.`
    )
  }

  return {
    ready: issues.length === 0,
    issues,
    warnings,
    sectionCount,
    questionCount,
    questionsWithOutcome,
    questionsWithKey,
    templateQuestionCount,
  }
}

export function normalizeTc(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, "")
  return digits.length === 11 ? digits : null
}

const TR_ASCII: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" }

/** Optik formlarda Türkçe harf çoğu zaman yoktur ("OZTURK"); karşılaştırma ASCII'ye indirgenmiş adla yapılır. */
function normalizePersonName(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/^\[[^\]]*\]\s*/, "") // TXT'deki [ogrenciNo] öneki
    .normalize("NFC")
    .replace(/[çğıöşüâîû]/g, (ch) => TR_ASCII[ch] ?? ch)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Ad-soyad benzerliği (0–1). Token Jaccard + alt dize. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizePersonName(a)
  const nb = normalizePersonName(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  if (na.replace(/\s/g, "") === nb.replace(/\s/g, "")) return 1

  const ta = new Set(na.split(" ").filter(Boolean))
  const tb = new Set(nb.split(" ").filter(Boolean))
  let inter = 0
  for (const t of ta) if (tb.has(t)) inter++
  const union = new Set([...ta, ...tb]).size
  const jaccard = union > 0 ? inter / union : 0

  const longer = na.length > nb.length ? na : nb
  const shorter = na.length > nb.length ? nb : na
  const contains = longer.includes(shorter) ? shorter.length / longer.length : 0

  return Math.max(jaccard, contains)
}
