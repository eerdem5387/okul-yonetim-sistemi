"use client"

import { useState } from "react"
import { AlertTriangle, CheckCircle2, Clock, Eye, Loader2, Undo2 } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { FileDrop } from "./file-drop"
import { ConfirmDialog, StatBox } from "./confirm-dialog"
import { ErrorChips, LockedNotice, Section } from "./step-shell"
import { fileToBase64, getAuthHeaders, isPreparing, isScanOpen, PRIMARY_BTN, readJson, ruleTextFor, type ExamDetail, type Readiness } from "./shared"

type PreviewRow = {
  index: number
  nameOnForm: string | null
  tcNumber: string | null
  bookletVariant: string | null
  matchedStudent: string | null
  errorCodes: string[]
  firstAnswers: string
  marked: number
}
type TxtPreview = {
  file: File
  base64: string
  parse: { rowCount: number; encodingUsed: string; formatMismatchRows?: number }
  summary: Record<string, number>
  rows: PreviewRow[]
}

export function ScanStep({
  exam,
  readiness,
  reload,
  onMarkReady,
  markingReady,
  onGoToReview,
  onGoTo,
}: {
  exam: ExamDetail
  readiness: Readiness | null
  reload: () => Promise<void>
  onMarkReady: () => void
  markingReady: boolean
  onGoToReview: (batchExternalId?: string) => void
  onGoTo: (step: "form" | "anahtar") => void
}) {
  const scanOpen = isScanOpen(exam.status)
  const [preview, setPreview] = useState<TxtPreview | null>(null)
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null)
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [toUndo, setToUndo] = useState<ExamDetail["scanBatches"][number] | null>(null)
  const [undoing, setUndoing] = useState(false)

  const uploadTxt = async (file: File) => {
    setBusy("preview")
    setPreview(null)
    try {
      const contentBase64 = await fileToBase64(file)
      const res = await fetch(`/api/exams/${exam.id}/scan-batches/from-txt`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ contentBase64, encoding: "cp1254", dryRun: true }),
      })
      const data = await readJson<{ error?: string; parse: TxtPreview["parse"]; summary: Record<string, number>; rows: PreviewRow[] }>(res)
      if (!res.ok) {
        notify(data.error ?? "Dosya okunamadı", "error")
        return
      }
      setPreview({ file, base64: contentBase64, parse: data.parse, summary: data.summary, rows: data.rows })
      setOnlyProblems((data.summary.unmatched ?? 0) > 0)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Dosya okunamadı", "error")
    } finally {
      setBusy(null)
    }
  }

  const commit = async () => {
    if (!preview) return
    setBusy("commit")
    try {
      const res = await fetch(`/api/exams/${exam.id}/scan-batches/from-txt`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          contentBase64: preview.base64,
          encoding: "cp1254",
          operatorNote: `Web TXT: ${preview.file.name}`,
        }),
      })
      const data = await readJson<{ error?: string; status?: string; summary?: Record<string, number> }>(res)
      if (!res.ok) {
        notify(data.error ?? "Kaydedilemedi", "error")
        return
      }
      const unmatched = data.summary?.unmatched ?? 0
      notify(
        data.status === "duplicate"
          ? "Bu dosya daha önce yüklenmiş; tekrar kaydedilmedi."
          : `${data.summary?.matched ?? 0} kağıt kaydedildi ve puanlandı` +
              (unmatched ? `, ${unmatched} kağıt eşleşmedi (Kontrol adımında eşleştirin).` : "."),
        data.status === "duplicate" ? "info" : unmatched ? "warning" : "success"
      )
      setPreview(null)
      await reload()
      if (unmatched) onGoToReview()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Kaydedilemedi", "error")
    } finally {
      setBusy(null)
    }
  }

  const undoBatch = async () => {
    if (!toUndo) return
    setUndoing(true)
    try {
      const res = await fetch(`/api/exams/${exam.id}/scan-batches/${toUndo.externalBatchId}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) notify(data.error ?? "Okutma silinemedi", "error")
      else notify("Okutma ve ondan gelen sonuçlar silindi.", "success")
      setToUndo(null)
      await reload()
    } finally {
      setUndoing(false)
    }
  }

  if (isPreparing(exam.status)) {
    if (!readiness?.ready) {
      const first = readiness?.issues[0]
      return (
        <LockedNotice
          reason={`Okutma için hazırlık tamamlanmalı: ${readiness?.issues.join(" ") || "form ve cevap anahtarı eksik."}`}
          onGo={() => onGoTo(first?.includes("anahtar") ? "anahtar" : "form")}
          goLabel={first?.includes("anahtar") ? "Cevap anahtarına git" : "Forma git"}
        />
      )
    }
    return (
      <Section title="Okutmaya aç" description="Hazırlık tamam. Okutmaya açınca ders ve soru yapısı kilitlenir; cevap anahtarı yayına kadar düzeltilebilir.">
        <Button className={PRIMARY_BTN} onClick={onMarkReady} disabled={markingReady}>
          {markingReady ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          Okutmaya aç
        </Button>
      </Section>
    )
  }

  const rows = preview ? (onlyProblems ? preview.rows.filter((r) => !r.matchedStudent || r.errorCodes.length) : preview.rows) : []

  return (
    <div className="space-y-4">
      {scanOpen && (
        <Section
          title="Optik okuyucu dosyası"
          description={
            <>
              Okuyucunun ürettiği <code>.txt</code> dosyasını bırakın. Önce okunan kağıtlar gösterilir; onaylarsanız kaydedilip puanlanır.
              Şube şube birden çok dosya yükleyebilirsiniz.
            </>
          }
        >
          {exam.scanTemplate && (
            <p className="mb-3 text-xs text-gray-500">
              Form: {exam.scanTemplate.label} · Net kuralı: {ruleTextFor(exam)}
            </p>
          )}
          {!preview && (
            <FileDrop
              accept=".txt,text/plain"
              title=".txt dosyasını sürükleyin ya da seçin"
              hint="Türkçe karakterler (CP1254) otomatik okunur"
              busy={busy === "preview"}
              onFile={(f) => void uploadTxt(f)}
            />
          )}

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-medium text-gray-900">Önizleme: {preview.file.name}</p>
                <span className="text-xs text-gray-500">Henüz kaydedilmedi</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatBox label="kağıt okundu" value={preview.parse.rowCount} />
                <StatBox label="eşleşti" value={preview.summary.matched ?? 0} tone="green" />
                <StatBox label="eşleşmedi" value={preview.summary.unmatched ?? 0} tone={(preview.summary.unmatched ?? 0) > 0 ? "red" : "gray"} />
                <StatBox label="isimle eşleşti" value={preview.summary.nameMatched ?? 0} tone={(preview.summary.nameMatched ?? 0) > 0 ? "purple" : "gray"} />
              </div>
              {(preview.summary.rescanned ?? 0) > 0 && (
                <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {preview.summary.rescanned} öğrencinin önceki sonucu bu dosyadaki kağıtla değişecek.
                </p>
              )}
              {(preview.parse.formatMismatchRows ?? 0) > 0 && (
                <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {preview.parse.formatMismatchRows} satır formla uyuşmuyor; bu kağıtlar puanlanmaz.
                </p>
              )}
              <p className="text-xs text-gray-500">
                İlk cevapların mantıklı göründüğünü kontrol edin (· boş, * çift işaret). Harfler kaymışsa yanlış form şablonu seçilmiştir.
              </p>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                Yalnızca sorunlu kağıtlar
              </label>
              <div className="max-h-96 overflow-auto rounded-lg border">
                <table className="w-full min-w-[600px] text-sm">
                  <thead className="sticky top-0 bg-gray-50 text-left text-gray-500">
                    <tr>
                      <th className="p-2">Formdaki ad</th>
                      <th className="p-2">Eşleşen öğrenci</th>
                      <th className="p-2">Kit.</th>
                      <th className="p-2">İlk 10 cevap</th>
                      <th className="p-2">Durum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.index} className={cn("border-t", !r.matchedStudent && "bg-red-50/60")}>
                        <td className="p-2">{r.nameOnForm || "—"}</td>
                        <td className="p-2">{r.matchedStudent ?? <span className="text-red-700">Eşleşmedi</span>}</td>
                        <td className="p-2">{r.bookletVariant ?? "—"}</td>
                        <td className="p-2 font-mono tracking-wider">{r.firstAnswers}</td>
                        <td className="p-2">
                          <ErrorChips codes={r.errorCodes} />
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-gray-500">
                          Sorunlu kağıt yok.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button className={PRIMARY_BTN} onClick={() => void commit()} disabled={!!busy}>
                  {busy === "commit" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {busy === "commit" ? "Kaydediliyor…" : "Kaydet ve puanla"}
                </Button>
                <Button variant="outline" onClick={() => setPreview(null)} disabled={!!busy}>
                  Vazgeç
                </Button>
              </div>
              {(preview.summary.unmatched ?? 0) > 0 && (
                <p className="text-xs text-gray-600">Eşleşmeyen kağıtları kaydettikten sonra Kontrol adımında öğrenci seçerek eşleştirebilirsiniz.</p>
              )}
            </div>
          )}
        </Section>
      )}

      <Section title={`Önceki okutmalar (${exam.scanBatches.length})`}>
        {exam.scanBatches.length === 0 ? (
          <p className="text-sm text-gray-500">Henüz dosya yüklenmedi.</p>
        ) : (
          <ol className="relative space-y-3 border-l-2 border-purple-100 pl-4">
            {exam.scanBatches.map((b) => {
              const unmatched = b.summaryJson?.unmatched ?? 0
              const fileName = b.operatorNote?.startsWith("Web TXT: ") ? b.operatorNote.slice(9) : null
              return (
                <li key={b.id} className="relative">
                  <span className="absolute -left-[23px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-purple-500" />
                  <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
                        <Clock className="h-3.5 w-3.5 text-gray-400" />
                        {new Date(b.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
                        <span className="text-gray-500">· {b._count.items} kağıt</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {fileName ? `${fileName} · ` : ""}
                        {b.operator.firstName} {b.operator.lastName}
                      </p>
                      {b.summaryJson && (
                        <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                          <span className="rounded bg-green-50 px-1.5 py-0.5 text-green-800">{b.summaryJson.matched ?? 0} eşleşti</span>
                          {unmatched > 0 && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">{unmatched} eşleşmedi (yüklemede)</span>}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => onGoToReview(b.externalBatchId)}>
                        <Eye className="h-4 w-4" /> Kağıtlar
                      </Button>
                      {scanOpen && (
                        <Button size="sm" variant="outline" className="text-red-600" onClick={() => setToUndo(b)}>
                          <Undo2 className="h-4 w-4" /> Geri al
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </Section>

      <ConfirmDialog
        open={!!toUndo}
        onOpenChange={(o) => !o && setToUndo(null)}
        title="Bu okutma geri alınsın mı?"
        description={
          toUndo
            ? `${new Date(toUndo.createdAt).toLocaleString("tr-TR")} tarihli ${toUndo._count.items} kağıtlık okutma ve ondan gelen sonuçlar silinir.`
            : undefined
        }
        confirmLabel="Geri al"
        tone="danger"
        busy={undoing}
        onConfirm={() => void undoBatch()}
      />
    </div>
  )
}
