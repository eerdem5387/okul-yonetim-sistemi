"use client"

import { useMemo, useState } from "react"
import { ChevronDown, Download, Loader2, Upload } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "./confirm-dialog"
import { Section } from "./step-shell"
import {
  cleanKeyLetters,
  downloadBlob,
  fileToBase64,
  getAuthHeaders,
  isScanOpen,
  PRIMARY_BTN,
  readJson,
  type ExamDetail,
} from "./shared"

type Variant = "A" | "B"
type Question = ExamDetail["questions"][number]
type SectionT = ExamDetail["sections"][number]

const isBase = (q: Question) => !q.bookletVariant || q.bookletVariant === "A"

/** Tek soru rozeti: girilen harf, eksik (·) ya da iptal (X) */
function KeyBadge({ no, value, pending }: { no: number; value: string | null; pending?: boolean }) {
  const cancelled = value === "X"
  return (
    <span
      title={`${no}. soru: ${!value ? "eksik" : cancelled ? "iptal (herkese doğru)" : value}`}
      className={cn(
        "flex h-8 w-7 flex-col items-center justify-center rounded-md border text-xs font-bold leading-none",
        !value && "border-dashed border-gray-300 bg-white text-gray-300",
        value && !cancelled && (pending ? "border-purple-300 bg-purple-50 text-purple-800" : "border-green-200 bg-green-50 text-green-800"),
        cancelled && "border-amber-300 bg-amber-50 text-amber-800"
      )}
    >
      <span className="text-[9px] font-normal opacity-60">{no}</span>
      {value ?? "·"}
    </span>
  )
}

function KeyRow({
  section,
  variant,
  saved,
  locked,
  showVariant,
  onApplied,
  examId,
}: {
  section: SectionT
  variant: Variant
  saved: Array<{ no: number; value: string | null }>
  locked: boolean
  showVariant: boolean
  onApplied: () => Promise<void>
  examId: string
}) {
  const count = section.questionEnd - section.questionStart + 1
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const letters = cleanKeyLetters(text)
  const typing = text.trim().length > 0

  const badges = typing
    ? Array.from({ length: count }, (_, i) => ({ no: section.questionStart + i, value: letters[i] ?? null }))
    : saved
  const entered = badges.filter((b) => b.value).length
  const cancelled = badges.filter((b) => b.value === "X").length
  const missing = count - entered
  const overflow = letters.length - count

  const apply = async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/exams/${examId}/questions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ keyPaste: { sectionId: section.id, variant, answers: letters } }),
      })
      const data = await readJson<{ error?: string; rescored?: number }>(res)
      if (!res.ok) {
        notify(data.error ?? "Anahtar kaydedilemedi", "error")
        return
      }
      notify(
        `${section.name}${showVariant ? ` (${variant})` : ""} anahtarı kaydedildi.` +
          (data.rescored ? ` ${data.rescored} öğrencinin sonucu yeniden hesaplandı.` : ""),
        "success"
      )
      setText("")
      await onApplied()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-gray-100 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">
          {showVariant && <span className="mr-1.5 rounded bg-gray-900 px-1.5 py-0.5 text-[11px] text-white">{variant}</span>}
          {section.name} <span className="font-normal text-gray-500">· {count} soru</span>
        </p>
        <p className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded bg-green-50 px-1.5 py-0.5 text-green-800">{entered - cancelled} girilen</span>
          {missing > 0 && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">{missing} eksik</span>}
          {cancelled > 0 && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{cancelled} iptal</span>}
          {typing && overflow > 0 && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">{overflow} fazla harf</span>}
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {badges.map((b) => (
          <KeyBadge key={b.no} no={b.no} value={b.value} pending={typing} />
        ))}
      </div>
      {!locked && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            rows={1}
            aria-label={`${section.name} ${variant} kitapçığı anahtarı`}
            className="min-h-[44px] flex-1 resize-y rounded-xl border border-gray-200 px-3 py-2.5 font-mono text-sm uppercase tracking-wider focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100"
            placeholder={`${count} harf yapıştırın (ör. ABCDA BDCCX…)`}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            size="sm"
            className={cn("h-11 sm:w-28", PRIMARY_BTN)}
            disabled={busy || letters.length !== count}
            title={letters.length !== count ? `${count} harf gerekli, ${letters.length} girildi` : undefined}
            onClick={() => void apply()}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Uygula
          </Button>
        </div>
      )}
    </div>
  )
}

export function AnswerKeyStep({ exam, reload }: { exam: ExamDetail; reload: () => Promise<void> }) {
  const keyLocked = exam.status === "PUBLISHED" || exam.status === "ARCHIVED"
  const scanOpen = isScanOpen(exam.status)
  const hasBooklet = exam.questions.some((q) => !isBase(q))
  const [bookletOpen, setBookletOpen] = useState(hasBooklet)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manual, setManual] = useState<Record<string, string>>({})

  const savedFor = (section: SectionT, variant: Variant) => {
    const byNo = new Map(
      exam.questions
        .filter((q) => (variant === "A" ? isBase(q) : q.bookletVariant === variant))
        .map((q) => [q.questionNo, q.correctAnswer])
    )
    return Array.from({ length: section.questionEnd - section.questionStart + 1 }, (_, i) => {
      const no = section.questionStart + i
      return { no, value: byNo.get(no) ?? null }
    })
  }

  const baseQuestions = useMemo(() => exam.questions.filter(isBase), [exam.questions])
  const manualDirty = Object.keys(manual).length > 0

  const removeBooklet = async () => {
    setBusy("remove-b")
    try {
      const res = await fetch(`/api/exams/${exam.id}/questions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ removeVariant: "B" }),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) notify(data.error ?? "B kitapçığı kaldırılamadı", "error")
      else notify("B kitapçığının ayrı anahtarı silindi.", "success")
      setConfirmRemove(false)
      setBookletOpen(false)
      await reload()
    } finally {
      setBusy(null)
    }
  }

  const saveManual = async () => {
    setBusy("manual")
    try {
      const questions = Object.entries(manual).map(([id, correctAnswer]) => ({ id, correctAnswer: correctAnswer || null }))
      const res = await fetch(`/api/exams/${exam.id}/questions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ bulk: true, questions }),
      })
      const data = await readJson<{ error?: string; rescored?: number }>(res)
      if (!res.ok) {
        notify(data.error ?? "Kaydedilemedi", "error")
        return
      }
      notify(
        data.rescored
          ? `Kaydedildi. ${data.rescored} öğrencinin sonucu yeni anahtarla yeniden hesaplandı.`
          : "Cevap anahtarı kaydedildi.",
        "success"
      )
      setManual({})
      await reload()
    } finally {
      setBusy(null)
    }
  }

  const downloadTemplate = async () => {
    const res = await fetch(`/api/exams/${exam.id}/import?template=answer_key`, { headers: getAuthHeaders() })
    if (!res.ok) {
      notify("Şablon indirilemedi", "error")
      return
    }
    await downloadBlob(res, "cevap-anahtari-sablon.csv")
  }

  const importKey = async (file: File) => {
    setBusy("import")
    try {
      const contentBase64 = await fileToBase64(file)
      const res = await fetch(`/api/exams/${exam.id}/import`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ kind: "answer_key", contentBase64, fileName: file.name }),
      })
      const data = await readJson<{ error?: string; updated?: number; skipped?: number; missingOutcomeCodes?: string[] }>(res)
      if (!res.ok) {
        notify(data.error ?? "İçe aktarma başarısız", "error")
        return
      }
      notify(
        `${data.updated ?? 0} cevap anahtarı güncellendi` +
          (data.skipped ? `, ${data.skipped} satır atlandı` : "") +
          (data.missingOutcomeCodes?.length ? `. Bulunamayan kazanım kodu: ${data.missingOutcomeCodes.join(", ")}` : "."),
        data.missingOutcomeCodes?.length ? "warning" : "success"
      )
      await reload()
    } catch (e) {
      notify(e instanceof Error ? e.message : "İçe aktarma hatası", "error")
    } finally {
      setBusy(null)
    }
  }

  if (exam.sections.length === 0) {
    return (
      <Section title="Cevap anahtarı">
        <p className="text-sm text-gray-600">Önce Form adımında optik formu ve dersleri tanımlayın.</p>
      </Section>
    )
  }

  return (
    <div className="space-y-4">
      <Section
        title="Cevap anahtarı"
        description={
          keyLocked ? (
            "Sınav yayınlandığı için anahtar kilitli."
          ) : (
            <>
              Her dersin cevaplarını yayınevinin anahtarından yapıştırın; boşluk ve rakamlar yok sayılır. İptal edilen soru için{" "}
              <code className="rounded bg-amber-50 px-1 text-amber-800">X</code> yazın (herkese doğru sayılır).
              {scanOpen && " Okutmadan sonra anahtar değişirse sonuçlar otomatik yeniden hesaplanır."}
            </>
          )
        }
        actions={
          !keyLocked && (
            <>
              <Button size="sm" variant="ghost" onClick={() => void downloadTemplate()}>
                <Download className="h-4 w-4" /> Excel şablonu
              </Button>
              <label
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border-2 border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50",
                  busy && "pointer-events-none opacity-50"
                )}
              >
                {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Excel/CSV yükle
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  disabled={!!busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void importKey(f)
                    e.target.value = ""
                  }}
                />
              </label>
            </>
          )
        }
      >
        <div className="space-y-3">
          {exam.sections.map((sec) => (
            <KeyRow
              key={`A-${sec.id}`}
              examId={exam.id}
              section={sec}
              variant="A"
              saved={savedFor(sec, "A")}
              locked={keyLocked}
              showVariant={hasBooklet || bookletOpen}
              onApplied={reload}
            />
          ))}
        </div>
      </Section>

      {(!keyLocked || hasBooklet) && (
        <section className="rounded-2xl border border-gray-100 bg-white shadow-sm">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 p-4 text-left sm:px-5"
            onClick={() => setBookletOpen((o) => !o)}
            aria-expanded={bookletOpen}
          >
            <span>
              <span className="block text-base font-semibold text-gray-900">B kitapçığı</span>
              <span className="block text-sm text-gray-600">
                {hasBooklet ? "Ayrı anahtar tanımlı" : "Soru sırası farklı ise ayrı anahtar girin; yoksa herkes A ile puanlanır."}
              </span>
            </span>
            <ChevronDown className={cn("h-5 w-5 shrink-0 text-gray-500 transition", bookletOpen && "rotate-180")} />
          </button>
          {bookletOpen && (
            <div className="space-y-3 border-t p-4 sm:px-5">
              {exam.sections.map((sec) => (
                <KeyRow
                  key={`B-${sec.id}`}
                  examId={exam.id}
                  section={sec}
                  variant="B"
                  saved={savedFor(sec, "B")}
                  locked={keyLocked}
                  showVariant
                  onApplied={reload}
                />
              ))}
              {hasBooklet && !keyLocked && (
                <Button size="sm" variant="outline" className="text-red-600" onClick={() => setConfirmRemove(true)}>
                  B kitapçığı anahtarını kaldır
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      {!keyLocked && (
        <section className="rounded-2xl border border-gray-100 bg-white shadow-sm">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 p-4 text-left sm:px-5"
            onClick={() => setManualOpen((o) => !o)}
            aria-expanded={manualOpen}
          >
            <span>
              <span className="block text-base font-semibold text-gray-900">Soru soru düzelt</span>
              <span className="block text-sm text-gray-600">Tek bir sorunun cevabını değiştirmek ya da iptal etmek için</span>
            </span>
            <ChevronDown className={cn("h-5 w-5 shrink-0 text-gray-500 transition", manualOpen && "rotate-180")} />
          </button>
          {manualOpen && (
            <div className="border-t p-4 sm:px-5">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-10">
                {baseQuestions.map((q) => {
                  const value = manual[q.id] ?? q.correctAnswer ?? ""
                  return (
                    <label key={q.id} className="flex flex-col gap-1 text-xs text-gray-500">
                      {q.questionNo}
                      <select
                        className={cn(
                          "h-9 rounded-lg border px-1 text-sm text-gray-900",
                          value === "X" && "border-amber-300 bg-amber-50",
                          manual[q.id] !== undefined && "border-purple-400"
                        )}
                        value={value}
                        onChange={(e) =>
                          setManual((m) => {
                            const next = { ...m }
                            if (e.target.value === (q.correctAnswer ?? "")) delete next[q.id]
                            else next[q.id] = e.target.value
                            return next
                          })
                        }
                      >
                        <option value="">—</option>
                        {["A", "B", "C", "D", "E"].map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                        <option value="X">İptal</option>
                      </select>
                    </label>
                  )
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" className={PRIMARY_BTN} disabled={!manualDirty || !!busy} onClick={() => void saveManual()}>
                  {busy === "manual" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {manualDirty ? `${Object.keys(manual).length} değişikliği kaydet` : "Değişiklik yok"}
                </Button>
                {manualDirty && (
                  <Button size="sm" variant="ghost" onClick={() => setManual({})}>
                    Geri al
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="B kitapçığı anahtarı kaldırılsın mı?"
        description="B kitapçıklı öğrenciler A anahtarıyla puanlanır."
        confirmLabel="Kaldır"
        tone="danger"
        busy={busy === "remove-b"}
        onConfirm={() => void removeBooklet()}
      />
    </div>
  )
}
