/**
 * Sınav yaşam döngüsü: Form → Cevap anahtarı → Kazanımlar → Okutma → Kontrol → Yayın & analiz.
 * Hem liste kartındaki ilerleme göstergesi hem detaydaki adım çubuğu bu hesabı kullanır.
 */
import { isPreparing } from "./shared"

export type StepId = "form" | "anahtar" | "kazanim" | "okutma" | "kontrol" | "yayin"
export type StepState = "done" | "current" | "todo" | "optional" | "locked"

export interface StepInfo {
  id: StepId
  label: string
  shortLabel: string
  state: StepState
  /** Kilitliyse neden; değilse kısa durum notu */
  note?: string
}

export interface LifecycleInput {
  status: string
  hasTemplate: boolean
  /** Hazırlık aşaması dışında null olabilir (liste yalnızca hazırlıktaki sınavlar için gönderir) */
  readiness: {
    ready: boolean
    issues: string[]
    sectionCount: number
    questionCount: number
    questionsWithKey: number
    questionsWithOutcome: number
  } | null
  batchCount: number
  resultCount: number
  unresolvedCount: number
}

export const STEP_ORDER: StepId[] = ["form", "anahtar", "kazanim", "okutma", "kontrol", "yayin"]

const LABELS: Record<StepId, [string, string]> = {
  form: ["Optik form", "Form"],
  anahtar: ["Cevap anahtarı", "Anahtar"],
  kazanim: ["Kazanımlar", "Kazanım"],
  okutma: ["Okutma", "Okutma"],
  kontrol: ["Kontrol", "Kontrol"],
  yayin: ["Yayın & analiz", "Yayın"],
}

const isKeyIssue = (issue: string) => issue.includes("cevap anahtarı eksik")
const isFormIssue = (issue: string) => !isKeyIssue(issue)

export function computeSteps(input: LifecycleInput): StepInfo[] {
  const { status, readiness } = input
  const preparing = isPreparing(status)
  const archived = status === "ARCHIVED"
  const published = status === "PUBLISHED" || archived
  const mk = (id: StepId, state: StepState, note?: string): StepInfo => ({
    id,
    label: LABELS[id][0],
    shortLabel: LABELS[id][1],
    state,
    note,
  })

  if (!preparing) {
    // Yapı kilitlendi: form ve anahtar hazırlığı tamamlanmış sayılır
    const scanDone = input.batchCount > 0 || input.resultCount > 0 || status === "IN_REVIEW" || published
    return [
      mk("form", "done", "Form kilitli"),
      mk("anahtar", "done", published ? "Kilitli" : "Yayına kadar düzeltilebilir"),
      mk("kazanim", "optional", "İsteğe bağlı"),
      mk(
        "okutma",
        scanDone && status !== "READY_FOR_SCAN" && status !== "SCANNING" ? "done" : "current",
        input.batchCount ? `${input.batchCount} dosya` : "Dosya bekleniyor"
      ),
      status === "IN_REVIEW"
        ? mk("kontrol", "current", input.unresolvedCount ? `${input.unresolvedCount} kağıt eşleşmedi` : "Sorun yok")
        : published
          ? mk("kontrol", "done")
          : mk("kontrol", "locked", "Önce optik okuyucu dosyası yüklenmeli"),
      published
        ? mk("yayin", "done", archived ? "Arşivde" : "Yayında")
        : status === "IN_REVIEW"
          ? mk("yayin", "todo", "Kontrolden sonra yayınlayın")
          : mk("yayin", "locked", "Sonuçlar kontrol edilince yayınlanır"),
    ]
  }

  const r = readiness
  const questionCount = r?.questionCount ?? 0
  const formIssues = (r?.issues ?? []).filter(isFormIssue)
  const keyIssues = (r?.issues ?? []).filter(isKeyIssue)
  const formDone = input.hasTemplate && (r?.sectionCount ?? 0) > 0 && questionCount > 0 && formIssues.length === 0
  const keyDone = questionCount > 0 && keyIssues.length === 0
  const outcomeDone = questionCount > 0 && (r?.questionsWithOutcome ?? 0) >= questionCount

  const steps: StepInfo[] = [
    mk("form", formDone ? "done" : "current", formDone ? undefined : formIssues[0] ?? "Optik form seçilmeli"),
    questionCount === 0
      ? mk("anahtar", "locked", "Önce optik formu ve dersleri tanımlayın")
      : mk(
          "anahtar",
          keyDone ? "done" : formDone ? "current" : "todo",
          keyDone ? undefined : `${questionCount - (r?.questionsWithKey ?? 0)} soruda anahtar eksik`
        ),
    questionCount === 0
      ? mk("kazanim", "locked", "Önce sorular oluşmalı")
      : mk("kazanim", outcomeDone ? "done" : "optional", outcomeDone ? undefined : "İsteğe bağlı"),
    r?.ready
      ? mk("okutma", "current", "Okutmaya açılabilir")
      : mk("okutma", "locked", (r?.issues ?? [])[0] ?? "Hazırlık tamamlanmalı"),
    mk("kontrol", "locked", "Önce okutma yapılmalı"),
    mk("yayin", "locked", "Sonuçlar kontrol edilince yayınlanır"),
  ]
  return steps
}

/** Kullanıcının şu an üzerinde çalışması gereken adım */
export function currentStep(steps: StepInfo[]): StepId {
  return (
    steps.find((s) => s.state === "current")?.id ??
    steps.find((s) => s.state === "todo")?.id ??
    [...steps].reverse().find((s) => s.state === "done")?.id ??
    "form"
  )
}

export interface NextAction {
  /** Bandın açıklama metni */
  text: string
  /** Ana buton metni */
  cta: string
  step: StepId
  /** Butonun doğrudan tetikleyeceği işlem (yoksa adıma gider) */
  action?: "markReady" | "publish"
  tone: "info" | "warning" | "success" | "done"
}

/** Sıradaki adım: liste kartındaki buton ve detaydaki "Sıradaki adım" bandı */
export function computeNextAction(input: LifecycleInput): NextAction {
  const { status, readiness: r } = input
  if (isPreparing(status)) {
    const questionCount = r?.questionCount ?? 0
    if (!input.hasTemplate || questionCount === 0 || (r?.sectionCount ?? 0) === 0) {
      return { text: "Optik formu seçin ya da yayınevinin .fmt dosyasını yükleyin.", cta: "Formu tanımla", step: "form", tone: "warning" }
    }
    const missingKey = questionCount - (r?.questionsWithKey ?? 0)
    const keyIssue = (r?.issues ?? []).find((i) => i.includes("cevap anahtarı eksik"))
    if (missingKey > 0) {
      return { text: `${missingKey} soruda cevap anahtarı eksik.`, cta: "Anahtarı gir", step: "anahtar", tone: "warning" }
    }
    if (keyIssue) return { text: keyIssue, cta: "Anahtarı tamamla", step: "anahtar", tone: "warning" }
    const otherIssue = (r?.issues ?? [])[0]
    if (otherIssue) return { text: otherIssue, cta: "Formu düzelt", step: "form", tone: "warning" }
    return {
      text: "Hazırlık tamam. Okutmaya açınca optik okuyucu dosyası yüklenebilir; ders ve soru yapısı kilitlenir.",
      cta: "Okutmaya aç",
      step: "okutma",
      action: "markReady",
      tone: "info",
    }
  }
  if (status === "READY_FOR_SCAN" || status === "SCANNING") {
    return { text: "Optik okuyucunun ürettiği .txt dosyasını yükleyin.", cta: "Kağıtları yükle", step: "okutma", tone: "info" }
  }
  if (status === "IN_REVIEW") {
    if (input.unresolvedCount > 0) {
      return {
        text: `${input.unresolvedCount} kağıt eşleşmedi ya da puanlanmadı. Öğrenciyle eşleştirin ya da okutmayı geri alın.`,
        cta: "Kontrol et",
        step: "kontrol",
        tone: "warning",
      }
    }
    return {
      text: `${input.resultCount} öğrencinin sonucu hazır, sorunlu kağıt yok.`,
      cta: "Yayınla",
      step: "yayin",
      action: "publish",
      tone: "success",
    }
  }
  if (status === "PUBLISHED") {
    return { text: "Sonuçlar yayında; veli ve öğretmenler görebilir.", cta: "Analizi gör", step: "yayin", tone: "done" }
  }
  return { text: "Sınav arşivde.", cta: "Görüntüle", step: "yayin", tone: "done" }
}
