"use client"

import { useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, ArrowRight, Check, FileUp, LayoutTemplate, Loader2 } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FileDrop } from "./file-drop"
import { FmtSectionsEditor } from "./fmt-sections-editor"
import {
  fileToBase64,
  getAuthHeaders,
  PRIMARY_BTN,
  readJson,
  type FmtSection,
  type ScanTemplate,
} from "./shared"

export interface ClassOption {
  id: string
  name: string
  grade: number
  section: string
}

type Scope = "GRADE" | "CLASS" | "WHOLE_SCHOOL"
type FormSource = "template" | "fmt" | "later"
type FmtPreview = { file: File; base64: string; label: string; sections: FmtSection[]; warnings: string[] }

const today = () => new Date().toISOString().slice(0, 10)

const SELECT = "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100"

/** "Yeni sınav" iki adımlı sihirbaz: (1) bilgiler, (2) optik form */
export function NewExamWizard({
  open,
  onOpenChange,
  classes,
  templates,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  classes: ClassOption[]
  templates: ScanTemplate[]
  onCreated: (examId: string, nextStep: "anahtar" | "form") => void
}) {
  const [step, setStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState({
    name: "",
    examType: "DENEME",
    examDate: today(),
    scope: "GRADE" as Scope,
    grade: "",
    classId: "",
    expectedParticipantCount: "",
  })
  const [source, setSource] = useState<FormSource>(templates.length ? "template" : "fmt")
  const [templateId, setTemplateId] = useState("")
  const [fmt, setFmt] = useState<FmtPreview | null>(null)
  const [fmtLoading, setFmtLoading] = useState(false)

  const reset = () => {
    setStep(1)
    setInfo({ name: "", examType: "DENEME", examDate: today(), scope: "GRADE", grade: "", classId: "", expectedParticipantCount: "" })
    setSource(templates.length ? "template" : "fmt")
    setTemplateId("")
    setFmt(null)
  }

  const close = (o: boolean) => {
    if (busy) return
    onOpenChange(o)
    if (!o) reset()
  }

  const step1Error = useMemo(() => {
    if (!info.name.trim()) return "Sınav adını girin"
    if (!info.examDate) return "Sınav tarihini seçin"
    if (info.scope === "GRADE" && !info.grade) return "Sınıf düzeyini seçin"
    if (info.scope === "CLASS" && !info.classId) return "Sınıfı seçin"
    return null
  }, [info])

  const selectedTemplate = templates.find((t) => t.id === templateId) ?? null
  const templateSections = selectedTemplate?.layoutJson?.answerSections ?? []

  const step2Error = useMemo(() => {
    if (source === "template" && !templateId) return "Bir şablon seçin"
    if (source === "fmt" && !fmt) return ".fmt dosyasını yükleyin"
    if (source === "fmt" && fmt && fmt.sections.some((s) => !s.name.trim())) return "Ders adları boş olamaz"
    return null
  }, [source, templateId, fmt])

  const previewFmt = async (file: File) => {
    setFmtLoading(true)
    try {
      const base64 = await fileToBase64(file)
      const res = await fetch("/api/exam-scan-templates/from-fmt", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ contentBase64: base64, fileName: file.name, previewOnly: true }),
      })
      const data = await readJson<{
        error?: string
        warnings?: string[]
        layout?: { label?: string; answerSections?: FmtSection[] }
      }>(res)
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
      setFmtLoading(false)
    }
  }

  const create = async () => {
    if (step1Error || step2Error) return
    setBusy(true)
    let examId: string | null = null
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: info.name.trim(),
          examType: info.examType,
          examDate: info.examDate,
          scope: info.scope,
          grade: info.scope === "WHOLE_SCHOOL" ? undefined : info.grade || undefined,
          classId: info.scope === "CLASS" ? info.classId : undefined,
          expectedParticipantCount: info.expectedParticipantCount || undefined,
          scanTemplateId: source === "template" ? templateId : undefined,
        }),
      })
      const data = await readJson<{ error?: string; exam?: { id: string } }>(res)
      if (!res.ok || !data.exam) {
        notify(data.error ?? "Sınav oluşturulamadı", "error")
        return
      }
      examId = data.exam.id

      if (source === "fmt" && fmt) {
        const fr = await fetch("/api/exam-scan-templates/from-fmt", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            contentBase64: fmt.base64,
            fileName: fmt.file.name,
            sectionOverrides: fmt.sections.map((s) => ({ activeLength: s.activeLength, name: s.name.trim() })),
            createSectionsForExamId: examId,
          }),
        })
        const fd = await readJson<{ error?: string }>(fr)
        if (!fr.ok) {
          notify(`Sınav oluşturuldu ama form kaydedilemedi: ${fd.error ?? "bilinmeyen hata"}. Form adımından tekrar deneyin.`, "warning")
          onCreated(examId, "form")
          return
        }
      } else if (source === "template" && templateSections.length) {
        // Şablondaki dersleri sınava aktar (mevcut bölüm API'si ile)
        for (let i = 0; i < templateSections.length; i++) {
          const s = templateSections[i]!
          const sr = await fetch(`/api/exams/${examId}/sections`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ name: s.name, questionStart: s.startQuestion, questionEnd: s.endQuestion, sortOrder: i }),
          })
          if (!sr.ok) {
            const sd = await readJson<{ error?: string }>(sr)
            notify(`Sınav oluşturuldu ama dersler aktarılamadı: ${sd.error ?? "bilinmeyen hata"}`, "warning")
            onCreated(examId, "form")
            return
          }
        }
        // Dersler hazır: sınav "yapılandırıldı" durumuna geçer (okutmaya açılabilmesi için gerekli)
        await fetch(`/api/exams/${examId}`, {
          method: "PUT",
          headers: getAuthHeaders(),
          body: JSON.stringify({ status: "CONFIGURED" }),
        })
      }

      notify("Sınav oluşturuldu. Şimdi cevap anahtarını girin.", "success")
      onCreated(examId, source === "later" || (source === "template" && !templateSections.length) ? "form" : "anahtar")
    } catch (e) {
      notify(e instanceof Error ? e.message : "Sınav oluşturulamadı", "error")
      if (examId) onCreated(examId, "form")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent closeOnEscape={!busy} className="max-w-2xl">
        <DialogHeader className="pr-10">
          <DialogTitle>Yeni sınav</DialogTitle>
          <DialogDescription>
            {step === 1 ? "1/2 · Sınav bilgileri" : "2/2 · Optik form: dersler ve soru sayıları"}
          </DialogDescription>
          <div className="flex gap-1 pt-2" aria-hidden>
            <span className="h-1.5 flex-1 rounded-full bg-purple-600" />
            <span className={cn("h-1.5 flex-1 rounded-full", step === 2 ? "bg-purple-600" : "bg-gray-200")} />
          </div>
        </DialogHeader>

        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="wz-name">Sınav adı</Label>
              <Input
                id="wz-name"
                autoFocus
                placeholder="ör. 8. Sınıf LGS Deneme 3"
                value={info.name}
                onChange={(e) => setInfo({ ...info, name: e.target.value })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wz-type">Tür</Label>
                <select id="wz-type" className={SELECT} value={info.examType} onChange={(e) => setInfo({ ...info, examType: e.target.value })}>
                  <option value="DENEME">Deneme</option>
                  <option value="LGS">LGS</option>
                  <option value="YKS">YKS</option>
                  <option value="KPSS">KPSS</option>
                  <option value="DIGER">Diğer</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wz-date">Tarih</Label>
                <Input id="wz-date" type="date" value={info.examDate} onChange={(e) => setInfo({ ...info, examDate: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Kapsam</Label>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {(
                  [
                    ["GRADE", "Düzey"],
                    ["CLASS", "Sınıf"],
                    ["WHOLE_SCHOOL", "Tüm okul"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={info.scope === v}
                    onClick={() => setInfo({ ...info, scope: v, grade: "", classId: "" })}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-sm font-medium",
                      info.scope === v ? "border-purple-500 bg-purple-50 text-purple-800" : "border-gray-200 text-gray-700 hover:border-purple-300"
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {info.scope === "GRADE" && (
              <div className="space-y-1.5">
                <Label htmlFor="wz-grade">Sınıf düzeyi</Label>
                <select id="wz-grade" className={SELECT} value={info.grade} onChange={(e) => setInfo({ ...info, grade: e.target.value })}>
                  <option value="">Seçin</option>
                  {[5, 6, 7, 8, 9, 10, 11, 12].map((g) => (
                    <option key={g} value={g}>
                      {g}. sınıflar
                    </option>
                  ))}
                </select>
              </div>
            )}
            {info.scope === "CLASS" && (
              <div className="space-y-1.5">
                <Label htmlFor="wz-class">Sınıf</Label>
                <select
                  id="wz-class"
                  className={SELECT}
                  value={info.classId}
                  onChange={(e) => {
                    const c = classes.find((x) => x.id === e.target.value)
                    setInfo({ ...info, classId: e.target.value, grade: c ? String(c.grade) : "" })
                  }}
                >
                  <option value="">Seçin</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="wz-expected">Beklenen katılım (isteğe bağlı)</Label>
              <Input
                id="wz-expected"
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="ör. 120"
                value={info.expectedParticipantCount}
                onChange={(e) => setInfo({ ...info, expectedParticipantCount: e.target.value })}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <SourceButton
                active={source === "template"}
                onClick={() => setSource("template")}
                icon={<LayoutTemplate className="h-5 w-5" />}
                title="Kayıtlı şablon"
                text="Daha önce yüklenmiş bir form"
              />
              <SourceButton
                active={source === "fmt"}
                onClick={() => setSource("fmt")}
                icon={<FileUp className="h-5 w-5" />}
                title=".fmt yükle"
                text="Yayınevinin form dosyası"
              />
            </div>

            {source === "template" && (
              <div className="space-y-3">
                {templates.length === 0 ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Kayıtlı şablon yok. .fmt dosyası yükleyin.</p>
                ) : (
                  <select className={SELECT} value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Optik şablon">
                    <option value="">Şablon seçin</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label} ({t.questionCount} soru)
                      </option>
                    ))}
                  </select>
                )}
                {selectedTemplate &&
                  (templateSections.length ? (
                    <div className="rounded-lg border p-3 text-sm">
                      <p className="mb-2 font-medium text-gray-800">Bu şablondan oluşturulacak dersler</p>
                      <ul className="grid gap-1 sm:grid-cols-2">
                        {templateSections.map((s, i) => (
                          <li key={i} className="flex justify-between gap-2 rounded bg-gray-50 px-2 py-1">
                            <span className="truncate">{s.name}</span>
                            <span className="shrink-0 text-gray-500">
                              {s.startQuestion}–{s.endQuestion}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-gray-500">
                        Soru sayılarını değiştirmeniz gerekiyorsa &quot;.fmt yükle&quot; seçeneğini kullanın.
                      </p>
                    </div>
                  ) : (
                    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                      Bu şablonda ders bilgisi yok. Sınav oluşturulduktan sonra dersleri Form adımında elle ekleyin.
                    </p>
                  ))}
              </div>
            )}

            {source === "fmt" &&
              (fmt ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium text-gray-800">{fmt.label}</p>
                    <Button size="sm" variant="ghost" onClick={() => setFmt(null)}>
                      Başka dosya
                    </Button>
                  </div>
                  {fmt.warnings.map((w) => (
                    <p key={w} className="flex items-start gap-2 text-sm text-amber-700">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {w}
                    </p>
                  ))}
                  <FmtSectionsEditor sections={fmt.sections} onChange={(sections) => setFmt({ ...fmt, sections })} />
                </div>
              ) : (
                <FileDrop
                  accept=".fmt,text/plain"
                  title=".fmt dosyasını sürükleyin ya da seçin"
                  hint="Dersler ve soru sayıları kaydetmeden önce gösterilir"
                  busy={fmtLoading}
                  onFile={(f) => void previewFmt(f)}
                />
              ))}

            <button
              type="button"
              className="text-xs text-gray-500 underline underline-offset-2"
              onClick={() => {
                setSource("later")
                setFmt(null)
                setTemplateId("")
              }}
            >
              Formu sonra seçeceğim
            </button>
            {source === "later" && (
              <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
                Sınav taslak olarak oluşturulur; formu detay sayfasındaki Form adımında seçersiniz.
              </p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {step === 1 ? (
            <Button variant="outline" onClick={() => close(false)}>
              Vazgeç
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setStep(1)} disabled={busy}>
              <ArrowLeft className="h-4 w-4" /> Geri
            </Button>
          )}
          <div className="flex flex-col items-stretch gap-1 sm:items-end">
            {step === 1 ? (
              <Button className={PRIMARY_BTN} disabled={!!step1Error} onClick={() => setStep(2)} title={step1Error ?? undefined}>
                Devam <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button className={PRIMARY_BTN} disabled={busy || !!step2Error} onClick={() => void create()} title={step2Error ?? undefined}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {busy ? "Oluşturuluyor…" : "Sınavı oluştur"}
              </Button>
            )}
            {(step === 1 ? step1Error : step2Error) && (
              <span className="text-center text-xs text-gray-500 sm:text-right">{step === 1 ? step1Error : step2Error}</span>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SourceButton({
  active,
  onClick,
  icon,
  title,
  text,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  title: string
  text: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 text-left",
        active ? "border-purple-500 bg-purple-50" : "border-gray-200 hover:border-purple-300"
      )}
    >
      <span className={cn("rounded-lg p-2", active ? "bg-purple-600 text-white" : "bg-gray-100 text-gray-600")}>{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{text}</span>
      </span>
    </button>
  )
}
