"use client"

import { useRef, useState } from "react"
import { Download, FileSpreadsheet, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { BULK_COMMIT_CHUNK, BULK_MAX_ROWS, type BulkRowInput } from "@/lib/wallet/bulk"
import { api, CHANNEL_TR, errorMessage, formatDate, formatTL, newKey, StatusPill, WalletShell } from "../shared"

type PreviewRow = {
  index: number
  tc: string
  studentName: string | null
  amountKurus: number | null
  channel: string | null
  documentNo: string | null
  transactionDate: string | null
  note: string | null
  needsApproval: boolean
  errors: string[]
}

type CommitResult = { index: number; ok: boolean; error?: string; receiptNo?: number; status?: string; duplicate?: boolean }

const HEADERS = ["TC", "Tutar", "Yöntem", "Belge No", "Tarih", "Açıklama"] as const

/** Başlık adından sütun: küçük harf, Türkçe karakterler sade */
function headerKey(value: unknown): keyof Omit<BulkRowInput, "index"> | null {
  const h = String(value ?? "")
    .toLocaleLowerCase("tr")
    .replace(/[ıi̇]/g, "i")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/[^a-z]/g, "")
  if (!h) return null
  if (h.startsWith("tc") || h.includes("kimlik")) return "tc"
  if (h.includes("tutar") || h.includes("miktar")) return "amount"
  if (h.includes("yontem") || h.includes("kanal") || h.includes("odemesekli") || h === "tur") return "channel"
  if (h.includes("belge") || h.includes("dekont") || h.includes("slip") || h.includes("referans")) return "documentNo"
  if (h.includes("tarih")) return "transactionDate"
  if (h.includes("aciklama") || h.includes("not")) return "note"
  return null
}

function cellValue(value: unknown): unknown {
  if (value instanceof Date) {
    // Excel tarih hücresi: yerel güne çevir (saat dilimi kaymasın)
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, "0")
    const d = String(value.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
  }
  return value
}

async function readSheet(file: File): Promise<BulkRowInput[]> {
  const XLSX = await import("xlsx")
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw new Error("Dosyada sayfa yok.")
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null })
  const headerRow = grid.findIndex((row) => row.some((c) => headerKey(c) === "tc") && row.some((c) => headerKey(c) === "amount"))
  if (headerRow < 0) throw new Error("Başlık satırı bulunamadı. En az “TC” ve “Tutar” sütunları olmalı; şablonu indirip kullanın.")
  const columns = grid[headerRow].map(headerKey)
  const rows: BulkRowInput[] = []
  for (const raw of grid.slice(headerRow + 1)) {
    if (!raw.some((c) => c !== null && String(c).trim() !== "")) continue
    const row: BulkRowInput = { index: rows.length }
    columns.forEach((key, i) => {
      if (key && row[key] === undefined) row[key] = cellValue(raw[i])
    })
    rows.push(row)
  }
  return rows
}

async function downloadTemplate() {
  const XLSX = await import("xlsx")
  const sheet = XLSX.utils.aoa_to_sheet([
    [...HEADERS],
    ["12345678901", 250, "Havale", "DEKONT-0001", "15.12.2026", ""],
    ["12345678902", 100, "Nakit", "", "", ""],
  ])
  sheet["!cols"] = [{ wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 30 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet, "Yüklemeler")
  XLSX.writeFile(wb, "kartli-odeme-toplu-yukleme.xlsx")
}

export default function TopluPage() {
  return (
    <WalletShell
      title="Excel ile yükleme"
      description="Banka hesabına gelen havaleleri tek dosyayla yükleyin. Dosya önce kontrol edilir, onaylayınca hatasız satırlar yüklenir."
    >
      {({ can }) => (can("wallet.create") ? <Bulk /> : <p className="text-sm text-slate-500">Bu ekran için yükleme yetkisi gerekir.</p>)}
    </WalletShell>
  )
}

function Bulk() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [rawRows, setRawRows] = useState<BulkRowInput[]>([])
  const [preview, setPreview] = useState<PreviewRow[] | null>(null)
  const [batchId, setBatchId] = useState(newKey())
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [results, setResults] = useState<Map<number, CommitResult> | null>(null)

  const reset = () => {
    setFileName(null)
    setRawRows([])
    setPreview(null)
    setResults(null)
    setProgress(null)
    setBatchId(newKey())
    if (fileInput.current) fileInput.current.value = ""
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    reset()
    setBusy(true)
    try {
      const rows = await readSheet(file)
      if (!rows.length) throw new Error("Dosyada yüklenecek satır yok.")
      if (rows.length > BULK_MAX_ROWS) throw new Error(`Tek dosyada en fazla ${BULK_MAX_ROWS} satır olabilir.`)
      setFileName(file.name)
      setRawRows(rows)
      const d = await api<{ rows: PreviewRow[] }>("/api/wallet/topups/bulk", { method: "POST", body: { mode: "preview", batchId, rows } })
      setPreview(d.rows)
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const valid = preview?.filter((r) => r.errors.length === 0) ?? []
  const invalid = (preview?.length ?? 0) - valid.length
  const validTotal = valid.reduce((s, r) => s + (r.amountKurus ?? 0), 0)

  const commit = async () => {
    if (!valid.length) return
    if (!window.confirm(`${valid.length} satır, toplam ${formatTL(validTotal)} yüklenecek. Devam edilsin mi?`)) return
    setBusy(true)
    const validIdx = new Set(valid.map((r) => r.index))
    const toSend = rawRows.filter((r) => validIdx.has(r.index))
    const out = new Map<number, CommitResult>()
    setProgress({ done: 0, total: toSend.length })
    try {
      for (let i = 0; i < toSend.length; i += BULK_COMMIT_CHUNK) {
        const chunk = toSend.slice(i, i + BULK_COMMIT_CHUNK)
        const d = await api<{ results: CommitResult[] }>("/api/wallet/topups/bulk", {
          method: "POST",
          body: { mode: "commit", batchId, rows: chunk },
        })
        d.results.forEach((r) => out.set(r.index, r))
        setResults(new Map(out))
        setProgress({ done: Math.min(i + chunk.length, toSend.length), total: toSend.length })
      }
      const ok = [...out.values()].filter((r) => r.ok).length
      notify(`${ok} yükleme yapıldı${out.size - ok ? `, ${out.size - ok} satır yüklenemedi` : ""}.`, ok === out.size ? "success" : "warning")
    } catch (e) {
      notify(`${errorMessage(e)} Aynı dosyayla “Yükle”ye tekrar basabilirsiniz; yüklenmiş satırlar ikinci kez yüklenmez.`, "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button onClick={() => fileInput.current?.click()} disabled={busy}>
          <Upload className="mr-1.5 h-4 w-4" /> Dosya seç
        </Button>
        <Button variant="outline" onClick={() => void downloadTemplate()}>
          <Download className="mr-1.5 h-4 w-4" /> Şablonu indir
        </Button>
        {fileName ? (
          <span className="inline-flex items-center gap-1 text-sm text-slate-600">
            <FileSpreadsheet className="h-4 w-4" /> {fileName}
          </span>
        ) : null}
      </div>
      <p className="text-sm text-slate-500">
        Sütunlar: <b>TC</b>, <b>Tutar</b>, Yöntem (Havale, Nakit, POS, Diğer; boşsa Havale), Belge No (havale ve POS’ta zorunlu), Tarih, Açıklama.
        Aynı dekont numarası ikinci kez yüklenmez.
      </p>

      {preview ? (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm">
              <b>{valid.length}</b> satır yüklenmeye hazır, toplam <b>{formatTL(validTotal)}</b>
              {invalid ? (
                <>
                  {" "}· <span className="text-red-700">{invalid} satır hatalı (yüklenmez)</span>
                </>
              ) : null}
            </div>
            <div className="ml-auto flex gap-2">
              <Button variant="outline" onClick={reset} disabled={busy}>
                Temizle
              </Button>
              <Button onClick={() => void commit()} disabled={busy || !valid.length || (results !== null && progress?.done === progress?.total)}>
                {progress && busy ? `Yükleniyor ${progress.done}/${progress.total}` : "Yükle"}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">TC</th>
                  <th className="px-3 py-2 font-medium">Öğrenci</th>
                  <th className="px-3 py-2 font-medium">Yöntem</th>
                  <th className="px-3 py-2 font-medium">Belge no</th>
                  <th className="px-3 py-2 font-medium">Tarih</th>
                  <th className="px-3 py-2 text-right font-medium">Tutar</th>
                  <th className="px-3 py-2 font-medium">Durum</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((r) => {
                  const res = results?.get(r.index)
                  return (
                    <tr key={r.index} className={`border-t border-slate-100 align-top ${r.errors.length ? "bg-red-50/50" : ""}`}>
                      <td className="px-3 py-2 text-slate-500">{r.index + 1}</td>
                      <td className="px-3 py-2 font-mono">{r.tc}</td>
                      <td className="px-3 py-2">{r.studentName ?? "—"}</td>
                      <td className="px-3 py-2">{r.channel ? CHANNEL_TR[r.channel] : "—"}</td>
                      <td className="px-3 py-2">{r.documentNo ?? ""}</td>
                      <td className="px-3 py-2">{r.transactionDate ? formatDate(r.transactionDate) : ""}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.amountKurus !== null ? formatTL(r.amountKurus) : "—"}</td>
                      <td className="px-3 py-2">
                        {res ? (
                          res.ok ? (
                            <StatusPill tone={res.status === "COMPLETED" ? "green" : "amber"}>
                              {res.status === "COMPLETED" ? `Yüklendi · makbuz ${res.receiptNo}` : `Onaya düştü · makbuz ${res.receiptNo}`}
                            </StatusPill>
                          ) : (
                            <span className="text-xs text-red-700">{res.error}</span>
                          )
                        ) : r.errors.length ? (
                          <span className="text-xs text-red-700">{r.errors.join("; ")}</span>
                        ) : r.needsApproval ? (
                          <StatusPill tone="amber">Onaya düşecek</StatusPill>
                        ) : (
                          <StatusPill tone="blue">Hazır</StatusPill>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}
