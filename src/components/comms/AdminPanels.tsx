"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { notify } from "@/lib/notify"
import { askConfirm } from "./ask-confirm"
import { TEMPLATE_KIND_LABEL } from "@/lib/comms/labels"
import { analyzeTemplate, scopeOfKind } from "@/lib/comms/placeholders"
import { FieldInsertBar, TemplateText, TemplateWarnings } from "./TemplateFields"
import { commsApi, EmptyState, Spinner } from "./shared"
import type { CommsTemplate } from "./types"

const KIND_ORDER = ["IHTAR", "TALIMAT", "PERSONEL_DUYURU", "SINIF_DUYURU", "PERSONEL_TALEP"] as const

/** Şablon yönetimi (Kurucu / Müdür / Sistem yöneticisi) */
export function TemplatesAdmin() {
  const [templates, setTemplates] = useState<CommsTemplate[] | null>(null)
  const [kindFilter, setKindFilter] = useState<string>("ALL")
  const [kind, setKind] = useState<string>("IHTAR")
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(async () => {
    try {
      const j = await commsApi<{ templates: CommsTemplate[] }>("/api/comms/templates?active=0")
      setTemplates(j.templates)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Şablonlar yüklenemedi")
      setTemplates([])
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const reset = () => {
    setEditingId(null)
    setTitle("")
    setBody("")
    setFormOpen(false)
  }

  const save = async () => {
    if (!(await askConfirm({ title: editingId ? "Şablon güncellensin mi?" : "Şablon eklensin mi?", description: `“${title.trim()}” şablonu kaydedilecek. Emin misiniz?` }))) return
    setBusy(true)
    try {
      await commsApi(editingId ? `/api/comms/templates/${editingId}` : "/api/comms/templates", {
        method: editingId ? "PATCH" : "POST",
        body: editingId ? { title, body } : { kind, title, body },
      })
      notify(editingId ? "Şablon güncellendi" : "Şablon eklendi")
      reset()
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Kaydedilemedi")
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (t: CommsTemplate) => {
    if (!(await askConfirm({ title: t.isActive ? "Şablon pasifleştirilsin mi?" : "Şablon aktifleştirilsin mi?", description: `“${t.title}” şablonu ${t.isActive ? "artık seçilemez" : "yeniden seçilebilir"}. Emin misiniz?` }))) return
    try {
      await commsApi(`/api/comms/templates/${t.id}`, { method: "PATCH", body: { isActive: !t.isActive } })
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Güncellenemedi")
    }
  }

  const scope = scopeOfKind(kind)
  const list = (templates ?? []).filter((t) => kindFilter === "ALL" || t.kind === kindFilter)

  if (!templates) return <Spinner />

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        {(["ALL", ...KIND_ORDER] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKindFilter(k)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              kindFilter === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
            }`}
          >
            {k === "ALL" ? "Tümü" : TEMPLATE_KIND_LABEL[k]}
          </button>
        ))}
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => {
            reset()
            setKind(kindFilter === "ALL" ? "IHTAR" : kindFilter)
            setFormOpen(true)
          }}
        >
          <Plus className="mr-1 h-4 w-4" /> Yeni şablon
        </Button>
      </div>

      {formOpen ? (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
            <select
              className="h-10 rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-100"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              disabled={Boolean(editingId)}
            >
              {KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {TEMPLATE_KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <Input placeholder="Şablon başlığı (iletinin konusu olur)" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <FieldInsertBar scope={scope} textareaRef={bodyRef} value={body} onChange={setBody} />
          <textarea
            ref={bodyRef}
            className="min-h-[10rem] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            placeholder="Şablon metni"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <TemplateWarnings scope={scope} texts={[title, body]} />
          {body.trim() ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold text-slate-500">Önizleme: mavi otomatik dolar, sarı gönderirken sorulur</p>
              <p className="font-semibold"><TemplateText text={title} scope={scope} /></p>
              <div className="mt-2 whitespace-pre-wrap break-words text-sm leading-6"><TemplateText text={body} scope={scope} /></div>
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button onClick={() => void save()} disabled={busy || analyzeTemplate(scope, title, body).unknown.length > 0 || !title.trim() || !body.trim()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editingId ? "Güncelle" : "Ekle"}
            </Button>
            <Button variant="outline" onClick={reset} disabled={busy}>
              Vazgeç
            </Button>
          </div>
        </div>
      ) : null}

      {list.length === 0 ? (
        <EmptyState title="Şablon yok" hint="Sık gönderilen ileti ve talepler için şablon ekleyerek zaman kazanın." />
      ) : (
        <ul className="divide-y rounded-xl border border-slate-200 bg-white">
          {list.map((t) => (
            <li key={t.id} className={`flex items-start justify-between gap-3 px-4 py-3 ${t.isActive ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-700">
                  {TEMPLATE_KIND_LABEL[t.kind as keyof typeof TEMPLATE_KIND_LABEL]}
                  {t.isActive ? "" : " · Pasif"}
                </p>
                <p className="font-medium text-slate-900">{t.title}</p>
                <p className="line-clamp-2 whitespace-pre-wrap text-xs text-slate-500"><TemplateText text={t.body} scope={scopeOfKind(t.kind)} /></p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingId(t.id)
                    setKind(t.kind)
                    setTitle(t.title)
                    setBody(t.body)
                    setFormOpen(true)
                  }}
                >
                  Düzenle
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void toggleActive(t)}>
                  {t.isActive ? "Pasifleştir" : "Aktifleştir"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
