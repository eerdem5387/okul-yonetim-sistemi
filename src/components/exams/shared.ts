/** Sınav ekranlarında ortak tipler, etiketler ve yardımcılar */

export function getAuthHeaders(): HeadersInit {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" }
}

export const EXAM_ACCESS_ROLES = ["admin", "counselor", "head_counselor", "student_affairs"] as const

export function canAccessExamPages(role: string | null): boolean {
  return role != null && (EXAM_ACCESS_ROLES as readonly string[]).includes(role)
}

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Hazırlanıyor",
  CONFIGURED: "Hazırlanıyor",
  READY_FOR_SCAN: "Okutmaya açık",
  SCANNING: "Okutuluyor",
  IN_REVIEW: "Kontrolde",
  PUBLISHED: "Yayında",
  ARCHIVED: "Arşiv",
}

export const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  CONFIGURED: "bg-blue-100 text-blue-700",
  READY_FOR_SCAN: "bg-green-100 text-green-700",
  SCANNING: "bg-yellow-100 text-yellow-800",
  IN_REVIEW: "bg-orange-100 text-orange-800",
  PUBLISHED: "bg-purple-100 text-purple-800",
  ARCHIVED: "bg-gray-200 text-gray-600",
}

export const EXAM_TYPE_LABELS: Record<string, string> = {
  DENEME: "Deneme",
  YKS: "YKS",
  LGS: "LGS",
  KPSS: "KPSS",
  DIGER: "Diğer",
}

export const isPreparing = (status: string) => status === "DRAFT" || status === "CONFIGURED"
export const isScanOpen = (status: string) =>
  status === "READY_FOR_SCAN" || status === "SCANNING" || status === "IN_REVIEW"

/** Okutma hata kodlarının Türkçe karşılıkları */
export const ERROR_LABELS: Record<string, string> = {
  TC_MISSING: "TC okunamadı",
  TC_INVALID: "TC hatalı",
  STUDENT_NOT_FOUND: "Öğrenci bulunamadı",
  OUT_OF_SCOPE: "Başka sınıf/şube",
  DUPLICATE_TC: "Aynı TC iki kez",
  DUPLICATE_STUDENT: "Aynı öğrenci iki kez",
  LOW_CONFIDENCE: "Okuma güveni düşük",
  AMBIGUOUS_ANSWER: "Çift işaret var",
  NAME_FALLBACK: "İsimle eşleşti",
  NAME_AMBIGUOUS: "Birden çok benzer isim",
  NAME_MISMATCH: "İsim TC ile uyuşmuyor",
  BOOKLET_MISSING: "Kitapçık okunamadı (A sayıldı)",
  RESCANNED: "Yeniden okutuldu",
  FORMAT_MISMATCH: "Satır formu uyuşmuyor (puanlanmadı)",
  REASSIGNED: "Öğrenci başka kağıda bağlandı",
}

export const BLOCKING_ERRORS = new Set([
  "STUDENT_NOT_FOUND",
  "DUPLICATE_TC",
  "DUPLICATE_STUDENT",
  "NAME_AMBIGUOUS",
  "TC_MISSING",
  "FORMAT_MISMATCH",
  "REASSIGNED",
])

export interface ExamDetail {
  id: string
  name: string
  examType: string
  examDate: string
  status: string
  grade: number | null
  description: string | null
  definitionVersion: number
  expectedParticipantCount: number | null
  class?: { id: string; name: string; grade: number; section: string } | null
  scanTemplate: { id: string; templateKey: string; label: string; questionCount: number } | null
  sections: Array<{ id: string; name: string; questionStart: number; questionEnd: number }>
  outcomes: Array<{ id: string; code: string | null; subject: string; topic: string; learningOutcome: string }>
  questions: Array<{
    id: string
    questionNo: number
    correctAnswer: string | null
    outcomeId: string | null
    bookletVariant: string | null
    outcome?: { subject: string; topic: string } | null
  }>
  scanBatches: Array<{
    id: string
    externalBatchId: string
    status: string
    operatorNote?: string | null
    summaryJson: Record<string, number> | null
    createdAt: string
    operator: { firstName: string; lastName: string }
    _count: { items: number }
  }>
  results: Array<{
    id: string
    netScore: number | null
    correctCount: number | null
    wrongCount: number | null
    blankCount: number | null
    ranking: number | null
    bookletVariant: string | null
    scores: { sections?: Array<{ name: string; net: number }>; rule?: string } | null
    student: { firstName: string; lastName: string; grade: string }
  }>
}

export interface Readiness {
  ready: boolean
  issues: string[]
  warnings?: string[]
  sectionCount: number
  questionCount: number
  questionsWithOutcome: number
  questionsWithKey: number
  templateQuestionCount?: number | null
}

export interface ScanTemplate {
  id: string
  templateKey: string
  label: string
  questionCount: number
  layoutJson?: {
    answerSections?: Array<{ name: string; startQuestion: number; endQuestion: number; activeLength?: number }>
  } | null
}

export type FmtSection = { name: string; activeLength: number; startQuestion: number; endQuestion: number }

export type BatchItem = {
  id: string
  itemIndex: number
  studentNameRaw: string | null
  bookletVariant: string | null
  matchStatus: string
  errorCodes: string[]
  examResultId?: string | null
  student: { id: string; firstName: string; lastName: string; grade: string } | null
}

export type ScopeStudent = { id: string; firstName: string; lastName: string; grade: string }

export const fileToBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? "")
      resolve(result.includes(",") ? result.split(",")[1]! : result)
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export async function readJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json().catch(() => ({}))) as T
}

export async function downloadBlob(res: Response, fileName: string) {
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

/** Net kuralı (sonuçta yazılıysa onu, değilse sınav türüne göre varsayılanı gösterir) */
export function ruleTextFor(exam: Pick<ExamDetail, "results" | "examType" | "grade">): string {
  return (
    exam.results.find((r) => r.scores?.rule)?.scores?.rule ??
    (exam.examType === "LGS" || (exam.grade != null && exam.grade >= 5 && exam.grade <= 8 && exam.examType !== "YKS")
      ? "3 yanlış 1 doğruyu götürür; çift işaret yanlış sayılır"
      : "4 yanlış 1 doğruyu götürür; çift işaret yanlış sayılır")
  )
}

/** Yapıştırılan anahtardaki geçerli harfler (rakam ve boşluklar yok sayılır, X = iptal) */
export const cleanKeyLetters = (raw: string) => raw.toUpperCase().replace(/[^A-EX]/g, "")

/** Varsayılan mavi gradyanı kaldırıp mor ana buton yapar */
export const PRIMARY_BTN = "bg-none bg-purple-600 text-white hover:bg-purple-700"
