"use client"

import { useMemo, useState } from "react"
import { Download, Loader2, Plus, Upload } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Section } from "./step-shell"
import { downloadBlob, fileToBase64, getAuthHeaders, isPreparing, PRIMARY_BTN, readJson, type ExamDetail } from "./shared"

export function OutcomesStep({ exam, reload }: { exam: ExamDetail; reload: () => Promise<void> }) {
  const catalogLocked = !isPreparing(exam.status)
  const mapLocked = exam.status === "PUBLISHED" || exam.status === "ARCHIVED"
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState({ code: "", subject: "", topic: "", learningOutcome: "" })
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [sectionFilter, setSectionFilter] = useState("")

  const baseQuestions = useMemo(
    () => exam.questions.filter((q) => !q.bookletVariant || q.bookletVariant === "A"),
    [exam.questions]
  )
  const mappedCount = baseQuestions.filter((q) => (mapping[q.id] ?? q.outcomeId ?? "") !== "").length
  const visibleQuestions = sectionFilter
    ? baseQuestions.filter((q) => {
        const s = exam.sections.find((x) => x.id === sectionFilter)
        return s ? q.questionNo >= s.questionStart && q.questionNo <= s.questionEnd : true
      })
    : baseQuestions
  const dirty = Object.keys(mapping).length

  const addOutcome = async () => {
    if (!form.subject.trim() || !form.topic.trim() || !form.learningOutcome.trim()) {
      notify("Ders, konu ve kazanım alanlarını girin", "warning")
      return
    }
    setBusy("add")
    try {
      const res = await fetch(`/api/exams/${exam.id}/outcomes`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(form),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) {
        notify(data.error ?? "Kazanım eklenemedi", "error")
        return
      }
      notify("Kazanım eklendi.", "success")
      setForm({ code: "", subject: form.subject, topic: "", learningOutcome: "" })
      await reload()
    } finally {
      setBusy(null)
    }
  }

  const importOutcomes = async (file: File) => {
    setBusy("import")
    try {
      const contentBase64 = await fileToBase64(file)
      const res = await fetch(`/api/exams/${exam.id}/import`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ kind: "outcomes", contentBase64, fileName: file.name }),
      })
      const data = await readJson<{ error?: string; imported?: number }>(res)
      if (!res.ok) notify(data.error ?? "İçe aktarma başarısız", "error")
      else notify(`${data.imported ?? 0} kazanım içe aktarıldı.`, "success")
      await reload()
    } catch (e) {
      notify(e instanceof Error ? e.message : "İçe aktarma hatası", "error")
    } finally {
      setBusy(null)
    }
  }

  const downloadTemplate = async () => {
    const res = await fetch(`/api/exams/${exam.id}/import?template=outcomes`, { headers: getAuthHeaders() })
    if (!res.ok) {
      notify("Şablon indirilemedi", "error")
      return
    }
    await downloadBlob(res, "kazanim-sablon.csv")
  }

  const saveMapping = async () => {
    setBusy("map")
    try {
      const questions = Object.entries(mapping).map(([id, outcomeId]) => ({ id, outcomeId: outcomeId || null }))
      const res = await fetch(`/api/exams/${exam.id}/questions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ bulk: true, questions }),
      })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) {
        notify(data.error ?? "Kaydedilemedi", "error")
        return
      }
      notify("Kazanım eşleştirmesi kaydedildi.", "success")
      setMapping({})
      await reload()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-purple-50 px-4 py-3 text-sm text-purple-900">
        Bu adım isteğe bağlıdır. Kazanım girilmezse netler yine hesaplanır; yalnızca kazanım analizi yapılmaz.
      </p>

      <Section
        title={`Kazanım kataloğu (${exam.outcomes.length})`}
        description={catalogLocked ? "Okutmaya açıldıktan sonra katalog değiştirilemez." : undefined}
        actions={
          !catalogLocked && (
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
                    if (f) void importOutcomes(f)
                    e.target.value = ""
                  }}
                />
              </label>
            </>
          )
        }
      >
        {!catalogLocked && (
          <div className="mb-3 grid gap-2 rounded-xl bg-gray-50 p-3 sm:grid-cols-[90px_1fr_1fr_2fr_auto]">
            <Input placeholder="Kod" aria-label="Kod" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            <Input placeholder="Ders" aria-label="Ders" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            <Input placeholder="Konu" aria-label="Konu" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            <Input
              placeholder="Kazanım"
              aria-label="Kazanım"
              value={form.learningOutcome}
              onChange={(e) => setForm({ ...form, learningOutcome: e.target.value })}
            />
            <Button variant="outline" onClick={() => void addOutcome()} disabled={!!busy}>
              {busy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Ekle
            </Button>
          </div>
        )}
        {exam.outcomes.length === 0 ? (
          <p className="text-sm text-gray-500">Henüz kazanım yok.</p>
        ) : (
          <div className="max-h-80 overflow-auto rounded-lg border">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="sticky top-0 bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="p-2">Kod</th>
                  <th className="p-2">Ders</th>
                  <th className="p-2">Konu</th>
                  <th className="p-2">Kazanım</th>
                </tr>
              </thead>
              <tbody>
                {exam.outcomes.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="p-2 text-gray-500">{o.code ?? "—"}</td>
                    <td className="p-2">{o.subject}</td>
                    <td className="p-2">{o.topic}</td>
                    <td className="p-2">{o.learningOutcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {exam.outcomes.length > 0 && baseQuestions.length > 0 && (
        <Section
          title="Soru – kazanım eşleştirmesi"
          description={`${mappedCount}/${baseQuestions.length} soru eşleşti`}
          actions={
            exam.sections.length > 1 && (
              <select
                className="h-9 rounded-xl border border-gray-200 bg-white px-2 text-sm"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                aria-label="Ders"
              >
                <option value="">Tüm dersler</option>
                {exam.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )
          }
        >
          <ul className="max-h-[28rem] space-y-1.5 overflow-auto pr-1">
            {visibleQuestions.map((q) => (
              <li key={q.id} className="grid grid-cols-[40px_1fr] items-center gap-2">
                <span className="text-right text-sm text-gray-500">{q.questionNo}</span>
                <select
                  className={cn(
                    "h-9 w-full min-w-0 rounded-lg border px-2 text-sm",
                    mapping[q.id] !== undefined && "border-purple-400"
                  )}
                  disabled={mapLocked}
                  value={mapping[q.id] ?? q.outcomeId ?? ""}
                  onChange={(e) =>
                    setMapping((m) => {
                      const next = { ...m }
                      if (e.target.value === (q.outcomeId ?? "")) delete next[q.id]
                      else next[q.id] = e.target.value
                      return next
                    })
                  }
                >
                  <option value="">—</option>
                  {exam.outcomes.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.code ? `${o.code} · ` : ""}
                      {o.subject} / {o.topic}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          {!mapLocked && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" className={PRIMARY_BTN} disabled={!dirty || !!busy} onClick={() => void saveMapping()}>
                {busy === "map" && <Loader2 className="h-4 w-4 animate-spin" />}
                {dirty ? `${dirty} değişikliği kaydet` : "Değişiklik yok"}
              </Button>
              {dirty > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setMapping({})}>
                  Geri al
                </Button>
              )}
            </div>
          )}
        </Section>
      )}
    </div>
  )
}
