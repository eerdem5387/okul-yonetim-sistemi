"use client"

import { useState, type RefObject } from "react"
import { AlertTriangle, Plus, UserRound } from "lucide-react"
import {
  analyzeTemplate, autoFieldsFor, autoLabel, autoToken, fillInputType, insertAtCursor, parseTemplate,
  type AutoValues, type FieldScope, type FillValues,
} from "@/lib/comms/placeholders"

const SUGGESTIONS: Record<FieldScope, string[]> = {
  notice: ["Olay tarihi", "Ders saati", "Son teslim tarihi", "Açıklama"],
  class: ["Etkinlik tarihi", "Etkinlik saati", "Yer", "Duyuru metni"],
  request: ["Talep tarihi", "Başlangıç tarihi", "Bitiş tarihi", "Talep gerekçesi"],
}

/** Metne alan ekleyen, kod bilgisi gerektirmeyen çubuk */
export function FieldInsertBar({ scope, textareaRef, value, onChange }: {
  scope: FieldScope
  textareaRef: RefObject<HTMLTextAreaElement | null>
  value: string
  onChange: (next: string) => void
}) {
  const [custom, setCustom] = useState("")
  const insert = (token: string) => {
    const el = textareaRef.current
    const r = insertAtCursor(value, token, el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length)
    onChange(r.value)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(r.caret, r.caret)
    })
  }
  const clean = custom.replace(/[[\]{}\n]/g, "").trim()
  const valid = /^[A-Za-zÇĞİÖŞÜçğıöşü].{1,59}$/.test(clean)
  const addCustom = () => {
    if (!valid) return
    insert(`[${clean}]`)
    setCustom("")
  }
  const chip = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset"
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-full text-xs text-slate-600">
          <b className="text-blue-700">Otomatik dolar:</b> {scope === "request" ? "sizin bilgilerinizle" : "her kişiye kendi bilgisi yazılır"}
        </span>
        {autoFieldsFor(scope).map((f) => (
          <button key={f.key} type="button" onClick={() => insert(autoToken(f.key))} className={`${chip} bg-blue-50 text-blue-800 ring-blue-200 hover:bg-blue-100`}>
            <UserRound className="h-3 w-3" /> {f.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-full text-xs text-slate-600">
          <b className="text-amber-700">Gönderirken sorulur:</b> boş bırakılırsa gönderilemez
        </span>
        {SUGGESTIONS[scope].map((s) => (
          <button key={s} type="button" onClick={() => insert(`[${s}]`)} className={`${chip} bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100`}>
            <Plus className="h-3 w-3" /> {s}
          </button>
        ))}
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              addCustom()
            }
          }}
          aria-label="Yeni alan adı"
          placeholder="Başka bir alan adı…"
          maxLength={60}
          className="h-7 w-40 rounded-full border border-slate-200 bg-white px-3 text-xs"
        />
        <button type="button" disabled={!valid} onClick={addCustom} className="text-xs font-semibold text-blue-700 disabled:text-slate-400">
          Ekle
        </button>
      </div>
    </div>
  )
}

/** Metni gösterir: dolan alanlar mavi, doldurulmayı bekleyenler sarı, hatalılar kırmızı */
export function TemplateText({ text, scope, auto, fills = {} }: {
  text: string
  scope: FieldScope
  auto?: AutoValues
  fills?: FillValues
}) {
  return (
    <>
      {parseTemplate(text, scope).map((s, i) => {
        if (s.type === "text") return <span key={i}>{s.text}</span>
        if (s.type === "unknown") return <mark key={i} className="rounded bg-red-100 px-1 text-red-800">{s.raw}</mark>
        const v = s.type === "auto" ? auto?.[s.key]?.trim() : fills[s.label]?.trim()
        const label = s.type === "auto" ? autoLabel(s.key) : s.label
        const cls = v || s.type === "auto" ? "bg-blue-50 text-blue-900" : "bg-amber-100 text-amber-900"
        return <mark key={i} title={label} className={`rounded px-1 ${cls} ${v ? "font-semibold" : "italic"}`}>{v || label}</mark>
      })}
    </>
  )
}

export function TemplateWarnings({ scope, texts }: { scope: FieldScope; texts: string[] }) {
  const { unknown } = analyzeTemplate(scope, ...texts)
  if (!unknown.length) return null
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>Burada kullanılamayan alan: <b>{unknown.join(", ")}</b>. Silip yukarıdaki butonlardan yeniden ekleyin.</span>
    </p>
  )
}

export function FillInput({ label, value, onChange, compact }: {
  label: string
  value: string
  onChange: (v: string) => void
  compact?: boolean
}) {
  const type = fillInputType(label)
  const cls = `w-full rounded-lg border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none ${value.trim() ? "border-slate-200 bg-white" : "border-amber-300 bg-amber-50"}`
  if (type === "long" && !compact)
    return <textarea aria-label={label} className={`${cls} min-h-[5rem]`} maxLength={5000} value={value} onChange={(e) => onChange(e.target.value)} />
  return (
    <input aria-label={label} className={cls} maxLength={5000} type={type === "date" ? "date" : type === "time" ? "time" : "text"} value={value} onChange={(e) => onChange(e.target.value)} />
  )
}

/** Talep ve sınıf duyurusu için alan formu */
export function FillForm({ labels, values, onChange }: {
  labels: string[]
  values: FillValues
  onChange: (next: FillValues) => void
}) {
  if (!labels.length) return null
  return (
    <div className="space-y-3 rounded-xl border border-amber-200 p-3">
      <p className="text-sm font-semibold text-slate-900">Şu bilgileri doldurun</p>
      {labels.map((l) => (
        <label key={l} className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">{l}</span>
          <FillInput label={l} value={values[l] ?? ""} onChange={(v) => onChange({ ...values, [l]: v })} />
        </label>
      ))}
    </div>
  )
}
