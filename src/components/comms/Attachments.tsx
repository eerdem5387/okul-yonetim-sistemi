"use client"

import { useRef, useState } from "react"
import { Download, FileSpreadsheet, FileText, ImageIcon, Loader2, Paperclip, X } from "lucide-react"
import { notify } from "@/lib/notify"
import {
  ATTACHMENT_HINT,
  ATTACHMENT_LIMITS,
  ATTACHMENT_MIME,
  attachmentProblem,
  attachmentTotalProblem,
  fileExt,
  formatFileSize,
} from "@/lib/comms/attachment-rules"
import { shrinkImage } from "@/lib/comms/shrink-image"
import { getAuthHeaders } from "./auth"
import type { CommsFile } from "./types"

export const ATTACHMENT_ACCEPT = ["image/*", ...Object.keys(ATTACHMENT_MIME).map((e) => `.${e}`)].join(",")

function authOnly(): Record<string, string> {
  const headers = { ...(getAuthHeaders() as Record<string, string>) }
  delete headers["Content-Type"]
  return headers
}

/** Yetkili uçtan dosya indirir */
export async function downloadFile(url: string, fallbackName: string) {
  const res = await fetch(url, { headers: authOnly(), cache: "no-store" })
  if (!res.ok) {
    const j = await res.json().catch(() => ({}))
    throw new Error(j.error || "Dosya indirilemedi")
  }
  const blob = await res.blob()
  const star = /filename\*=UTF-8''([^;]+)/i.exec(res.headers.get("content-disposition") || "")
  const href = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = href
  a.download = star ? decodeURIComponent(star[1]) : fallbackName
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Safari indirmeyi başlatmadan adres kapanmasın
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

function FileIcon({ name }: { name: string }) {
  const ext = fileExt(name)
  const cls = "h-5 w-5 shrink-0"
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return <ImageIcon className={`${cls} text-violet-600`} />
  if (["xls", "xlsx", "csv"].includes(ext)) return <FileSpreadsheet className={`${cls} text-emerald-600`} />
  return <FileText className={`${cls} ${ext === "pdf" ? "text-red-600" : "text-blue-600"}`} />
}

/** İletideki ekler: dokununca iner */
export function AttachmentList({ files, className }: { files?: CommsFile[]; className?: string }) {
  const [busyId, setBusyId] = useState<string | null>(null)
  if (!files?.length) return null
  return (
    <section className={className} aria-label="Ekler">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
        <Paperclip className="h-3.5 w-3.5" /> Ekler ({files.length})
      </p>
      <ul className="space-y-1.5">
        {files.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={async () => {
                setBusyId(f.id)
                try {
                  await downloadFile(`/api/comms/attachments/${f.id}`, f.name)
                } catch (e) {
                  notify(e instanceof Error ? e.message : "Dosya indirilemedi")
                } finally {
                  setBusyId(null)
                }
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm text-slate-900 hover:bg-slate-50"
            >
              <FileIcon name={f.name} />
              <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
              <span className="shrink-0 text-xs text-slate-500">{formatFileSize(f.size)}</span>
              {busyId === f.id ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-500" />
              ) : (
                <Download className="h-4 w-4 shrink-0 text-blue-700" aria-label="İndir" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Gönderen için dosya ekleme alanı (seç veya sürükle bırak). Büyük fotoğraf küçültülür, büyük belge reddedilir. */
export function AttachmentPicker({
  files,
  onAdd,
  onRemove,
  onBusyChange,
}: {
  files: CommsFile[]
  onAdd: (file: CommsFile) => void
  onRemove: (id: string) => void
  onBusyChange: (busy: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [over, setOver] = useState(false)
  const total = files.reduce((t, f) => t + f.size, 0)
  const full = files.length >= ATTACHMENT_LIMITS.count

  const add = async (picked: File[]) => {
    if (uploading || !picked.length) return
    const problems: string[] = []
    const current = [...files]
    onBusyChange(true)
    setErrors([])
    try {
      for (const original of picked) {
        setUploading(original.name)
        try {
          const file = await shrinkImage(original)
          const problem = attachmentProblem(file.name, file.size) || attachmentTotalProblem(current, file.size)
          if (problem) throw new Error(problem)
          const form = new FormData()
          form.append("file", file)
          const res = await fetch("/api/comms/attachments", { method: "POST", headers: authOnly(), body: form })
          const j = (await res.json().catch(() => ({}))) as { attachment?: CommsFile; error?: string }
          if (!res.ok || !j.attachment) throw new Error(j.error || `“${file.name}” yüklenemedi. Yeniden deneyin.`)
          current.push(j.attachment)
          onAdd(j.attachment)
        } catch (e) {
          const msg = e instanceof TypeError ? `“${original.name}” yüklenemedi. İnternet bağlantınızı kontrol edin.` : e instanceof Error ? e.message : ""
          if (msg && !problems.includes(msg)) problems.push(msg)
        }
      }
    } finally {
      setUploading(null)
      setErrors(problems)
      onBusyChange(false)
      if (input.current) input.current.value = ""
    }
  }

  const remove = (id: string) => {
    setErrors([])
    onRemove(id)
    void fetch(`/api/comms/attachments/${id}`, { method: "DELETE", headers: authOnly() }).catch(() => undefined)
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-slate-700">
        Dosya ekle <span className="font-normal text-slate-400">(isteğe bağlı)</span>
      </p>
      {files.length ? (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <FileIcon name={f.name} />
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{f.name}</span>
              <span className="shrink-0 text-xs text-slate-500">{formatFileSize(f.size)}</span>
              <button type="button" aria-label={`${f.name} dosyasını kaldır`} onClick={() => remove(f.id)} className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700">
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <p className="text-xs text-slate-500">En fazla {ATTACHMENT_LIMITS.count} dosya eklenebilir.</p>
      ) : (
        <button
          type="button"
          disabled={uploading !== null}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            void add([...e.dataTransfer.files])
          }}
          className={`flex w-full flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-4 text-sm transition ${
            over ? "border-blue-600 bg-blue-50" : "border-slate-300 bg-white hover:bg-slate-50"
          }`}
        >
          <span className="flex max-w-full items-center gap-2 font-medium text-blue-700">
            {uploading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Paperclip className="h-4 w-4 shrink-0" />}
            <span className="truncate">{uploading ? `${uploading} yükleniyor…` : "Dosya seç veya buraya sürükle"}</span>
          </span>
          <span className="text-xs text-slate-500">{ATTACHMENT_HINT}</span>
        </button>
      )}
      <input ref={input} type="file" multiple accept={ATTACHMENT_ACCEPT} className="hidden" onChange={(e) => void add([...(e.target.files ?? [])])} />
      {errors.length ? (
        <div role="alert" className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {errors.map((m) => <p key={m}>{m}</p>)}
        </div>
      ) : null}
      {files.length > 1 ? <p className="text-xs text-slate-500">Toplam {formatFileSize(total)} / 8 MB</p> : null}
    </div>
  )
}
