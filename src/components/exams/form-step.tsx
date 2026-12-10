"use client"

import { useState } from "react"
import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react"
import { notify } from "@/lib/notify"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FileDrop } from "./file-drop"
import { FmtSectionsEditor } from "./fmt-sections-editor"
import { ConfirmDialog } from "./confirm-dialog"
import { Section } from "./step-shell"
import {
  EXAM_TYPE_LABELS,
  fileToBase64,
  getAuthHeaders,
  isPreparing,
  PRIMARY_BTN,
  readJson,
  ruleTextFor,
  type ExamDetail,
  type FmtSection,
  type Readiness,
  type ScanTemplate,
} from "./shared"

type FmtPreview = { file: File; base64: string; label: string; sections: FmtSection[]; warnings: string[] }

const SELECT = "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100 disabled:bg-gray-50"

export function FormStep({
  exam,
  readiness,
  templates,
  onTemplatesChange,
  reload,
  onDone,
}: {
  exam: ExamDetail
  readiness: Readiness | null
  templates: ScanTemplate[]
  onTemplatesChange: (t: ScanTemplate[]) => void
  reload: () => Promise<void>
  /** Dersler oluşunca cevap anahtarı adımına geç */
  onDone: () => void
}) {
  const locked = !isPreparing(exam.status)
  const [busy, setBusy] = useState<string | null>(null)
  const [fmt, setFmt] = useState<FmtPreview | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [sectionForm, setSectionForm] = useState({ name: "", questionStart: "", questionEnd: "" })

  const keyedCount = exam.questions.filter((q) => q.correctAnswer).length
  const scope = exam.class ? exam.class.name : exam.grade ? `${exam.grade}. sınıflar` : "Tüm okul"

  const refreshTemplates = async () => {
    const res = await fetch("/api/exam-scan-templates", { headers: getAuthHeaders() })
    const data = await readJson<{ templates?: ScanTemplate[] }>(res)
    onTemplatesChange(data.templates ?? [])
  }

  const saveTemplate = async (scanTemplateId: string) => {
    setBusy("template")
    try {
      const res = await fetch(`/api/exams/${exam.id}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ scanTemplateId: scanTemplateId || null }),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) notify(data.error ?? "Şablon kaydedilemedi", "error")
      else notify("Optik form şablonu atandı.", "success")
      await reload()
    } finally {
      setBusy(null)
    }
  }

  const seedTemplates = async () => {
    setBusy("seed")
    try {
      await fetch("/api/exam-scan-templates", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ seed: true }),
      })
      await refreshTemplates()
    } finally {
      setBusy(null)
    }
  }

  const previewFmt = async (file: File) => {
    setBusy("fmt-preview")
    try {
      const base64 = await fileToBase64(file)
      const res = await fetch("/api/exam-scan-templates/from-fmt", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ contentBase64: base64, fileName: file.name, previewOnly: true }),
      })
      const data = await readJson<{ error?: string; warnings?: string[]; layout?: { label?: string; answerSections?: FmtSection[] } }>(res)
      if (!res.ok) {
        notify(data.error ?? "Form şablonu okunamadı", "error")
        return
      }
      setFmt({
        file,
        base64,
        label: data.layout?.label ?? file.name,
        sections: (data.layout?.answerSections ?? []).map((s) => ({ ...s })),
        warnings: data.warnings ?? [],
      })
    } catch (e) {
      notify(e instanceof Error ? e.message : "Form şablonu okunamadı", "error")
    } finally {
      setBusy(null)
    }
  }

  const saveFmt = async (createSections: boolean) => {
    if (!fmt) return
    setConfirmReplace(false)
    setBusy(createSections ? "fmt-sections" : "fmt-template")
    try {
      const res = await fetch("/api/exam-scan-templates/from-fmt", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          contentBase64: fmt.base64,
          fileName: fmt.file.name,
          sectionOverrides: fmt.sections.map((s) => ({ activeLength: s.activeLength, name: s.name })),
          createSectionsForExamId: createSections ? exam.id : undefined,
        }),
      })
      const data = await readJson<{ error?: string; template?: { id: string }; layout?: { answerSections?: unknown[] } }>(res)
      if (!res.ok) {
        notify(data.error ?? "Form şablonu kaydedilemedi", "error")
        return
      }
      await refreshTemplates()
      if (!createSections && data.template?.id) await saveTemplate(data.template.id)
      notify(
        createSections
          ? `Form kaydedildi, ${data.layout?.answerSections?.length ?? 0} ders oluşturuldu. Şimdi cevap anahtarını girin.`
          : "Form şablonu kaydedildi ve sınava atandı.",
        "success"
      )
      setFmt(null)
      await reload()
      if (createSections) onDone()
    } finally {
      setBusy(null)
    }
  }

  const addSection = async () => {
    const start = Number(sectionForm.questionStart)
    const end = Number(sectionForm.questionEnd)
    if (!sectionForm.name.trim() || !start || !end || end < start) {
      notify("Ders adı ile geçerli başlangıç ve bitiş soru numarasını girin", "warning")
      return
    }
    setBusy("section")
    try {
      const res = await fetch(`/api/exams/${exam.id}/sections`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ name: sectionForm.name.trim(), questionStart: start, questionEnd: end, sortOrder: exam.sections.length }),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) {
        notify(data.error ?? "Ders eklenemedi", "error")
        return
      }
      if (exam.status === "DRAFT") {
        await fetch(`/api/exams/${exam.id}`, { method: "PUT", headers: getAuthHeaders(), body: JSON.stringify({ status: "CONFIGURED" }) })
      }
      notify(`${sectionForm.name.trim()} eklendi.`, "success")
      setSectionForm({ name: "", questionStart: String(end + 1), questionEnd: "" })
      await reload()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <Section
          title="Optik form"
          description={
            locked
              ? "Sınav okutmaya açıldığı için form ve ders yapısı kilitli."
              : "Kayıtlı bir şablon seçin ya da yayınevinin .fmt form dosyasını yükleyin."
          }
        >
          <div className="space-y-3">
            {templates.length === 0 && !locked && (
              <Button variant="outline" size="sm" onClick={() => void seedTemplates()} disabled={busy === "seed"}>
                {busy === "seed" && <Loader2 className="h-4 w-4 animate-spin" />}
                Hazır şablonları yükle
              </Button>
            )}
            <div className="flex items-center gap-2">
              <select
                className={SELECT}
                aria-label="Optik form şablonu"
                value={exam.scanTemplate?.id ?? ""}
                disabled={locked || !!busy}
                onChange={(e) => void saveTemplate(e.target.value)}
              >
                <option value="">Şablon seçin</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} ({t.questionCount} soru)
                  </option>
                ))}
              </select>
              {busy === "template" && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-purple-600" />}
            </div>

            {!locked &&
              (fmt ? (
                <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium text-gray-900">{fmt.label}</p>
                    <Button size="sm" variant="ghost" onClick={() => setFmt(null)} disabled={!!busy}>
                      Vazgeç
                    </Button>
                  </div>
                  {fmt.warnings.map((w) => (
                    <p key={w} className="flex items-start gap-2 text-sm text-amber-700">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {w}
                    </p>
                  ))}
                  <FmtSectionsEditor sections={fmt.sections} disabled={!!busy} onChange={(sections) => setFmt({ ...fmt, sections })} />
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button
                      className={PRIMARY_BTN}
                      size="sm"
                      disabled={!!busy}
                      onClick={() => (exam.questions.length ? setConfirmReplace(true) : void saveFmt(true))}
                    >
                      {busy === "fmt-sections" && <Loader2 className="h-4 w-4 animate-spin" />}
                      Kaydet ve dersleri oluştur
                    </Button>
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void saveFmt(false)}>
                      {busy === "fmt-template" && <Loader2 className="h-4 w-4 animate-spin" />}
                      Yalnızca şablon olarak ata
                    </Button>
                  </div>
                </div>
              ) : (
                <FileDrop
                  accept=".fmt,text/plain"
                  title=".fmt dosyasını sürükleyin ya da seçin"
                  hint="Dersler ve soru sayıları kaydetmeden önce gösterilir"
                  busy={busy === "fmt-preview"}
                  disabled={!!busy}
                  onFile={(f) => void previewFmt(f)}
                />
              ))}
          </div>
        </Section>

        <Section
          title={`Dersler (${exam.sections.length})`}
          description={exam.sections.length ? `${readiness?.questionCount ?? exam.questions.length} soru` : "Henüz ders yok"}
        >
          {exam.sections.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {exam.sections.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm">
                  <span className="truncate font-medium text-gray-800">{s.name}</span>
                  <span className="shrink-0 text-gray-500">
                    {s.questionStart}–{s.questionEnd} · {s.questionEnd - s.questionStart + 1} soru
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!locked && (
            <details className="mt-3 rounded-lg border p-3 text-sm" open={exam.sections.length === 0 && !exam.scanTemplate}>
              <summary className="cursor-pointer font-medium text-gray-700">Ders elle ekle (form dosyası kullanmıyorsanız)</summary>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_100px_100px_auto] sm:items-end">
                <div className="col-span-2 space-y-1 sm:col-span-1">
                  <Label htmlFor="sec-name">Ders</Label>
                  <Input id="sec-name" placeholder="Türkçe" value={sectionForm.name} onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sec-start">İlk soru</Label>
                  <Input id="sec-start" type="number" inputMode="numeric" value={sectionForm.questionStart} onChange={(e) => setSectionForm({ ...sectionForm, questionStart: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sec-end">Son soru</Label>
                  <Input id="sec-end" type="number" inputMode="numeric" value={sectionForm.questionEnd} onChange={(e) => setSectionForm({ ...sectionForm, questionEnd: e.target.value })} />
                </div>
                <Button className="col-span-2 sm:col-span-1" variant="outline" onClick={() => void addSection()} disabled={!!busy}>
                  {busy === "section" && <Loader2 className="h-4 w-4 animate-spin" />}
                  Ekle
                </Button>
              </div>
            </details>
          )}
        </Section>
      </div>

      <div className="space-y-4">
        <Section title="Sınav bilgileri">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-gray-500">Tür</dt>
            <dd>{EXAM_TYPE_LABELS[exam.examType] ?? exam.examType}</dd>
            <dt className="text-gray-500">Tarih</dt>
            <dd>{new Date(exam.examDate).toLocaleDateString("tr-TR")}</dd>
            <dt className="text-gray-500">Kapsam</dt>
            <dd>{scope}</dd>
            <dt className="text-gray-500">Beklenen</dt>
            <dd>{exam.expectedParticipantCount ?? "—"}</dd>
            {exam.description && (
              <>
                <dt className="text-gray-500">Açıklama</dt>
                <dd>{exam.description}</dd>
              </>
            )}
          </dl>
        </Section>

        {readiness && (
          <Section title="Okutmaya açmadan önce">
            <ul className="space-y-1.5 text-sm">
              {readiness.issues.length === 0 ? (
                <li className="flex items-center gap-2 text-green-700">
                  <CheckCircle2 className="h-4 w-4" /> Tüm maddeler tamam
                </li>
              ) : (
                readiness.issues.map((issue) => (
                  <li key={issue} className="flex items-start gap-2 text-orange-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {issue}
                  </li>
                ))
              )}
              {readiness.warnings?.map((w) => (
                <li key={w} className="flex items-start gap-2 text-gray-600">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" /> {w}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-gray-500">Net kuralı: {ruleTextFor(exam)}.</p>
          </Section>
        )}
      </div>

      <ConfirmDialog
        open={confirmReplace}
        onOpenChange={setConfirmReplace}
        title="Dersler yeniden oluşturulsun mu?"
        description="Mevcut dersler ve sorular silinip formdan yeniden kurulur."
        confirmLabel="Yeniden oluştur"
        tone="danger"
        busy={busy === "fmt-sections"}
        onConfirm={() => void saveFmt(true)}
      >
        {keyedCount > 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {keyedCount} sorunun girilmiş cevap anahtarı ve kazanım eşleşmeleri silinecek; yeniden girmeniz gerekir.
          </p>
        )}
      </ConfirmDialog>
    </div>
  )
}
