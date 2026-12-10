"use client"

import { useMemo, useState } from "react"
import { Link2, Loader2, Send, XCircle } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog, StatBox } from "./confirm-dialog"
import { ResultsTable, averageNet } from "./results-table"
import { ErrorChips, Section } from "./step-shell"
import { StudentPickerDialog } from "./student-picker-dialog"
import {
  ERROR_LABELS,
  getAuthHeaders,
  isScanOpen,
  PRIMARY_BTN,
  readJson,
  type BatchItem,
  type ExamDetail,
  type ScopeStudent,
} from "./shared"

export type ReviewItem = BatchItem & { batchExternalId: string; batchCreatedAt: string }

/** Sonuca dönüşmemiş kağıt (eşleşmedi ya da puanlanmadı) */
export const isUnresolved = (i: ReviewItem) => !i.examResultId
/** İncelenmesi gereken kağıt: sonuçsuz ya da (elle düzeltilmemiş) hata kodlu */
export const isProblem = (i: ReviewItem) => isUnresolved(i) || (i.matchStatus !== "MANUAL" && i.errorCodes.length > 0)

type Filter = "problems" | "unresolved" | "all" | `code:${string}`

export function ReviewStep({
  exam,
  items,
  itemsLoading,
  initialBatch,
  scopeStudents,
  scopeLoading,
  loadScopeStudents,
  reload,
  onPublish,
  onReject,
}: {
  exam: ExamDetail
  items: ReviewItem[]
  itemsLoading: boolean
  initialBatch: string
  scopeStudents: ScopeStudent[]
  scopeLoading: boolean
  loadScopeStudents: () => void
  reload: () => Promise<void>
  onPublish: () => void
  onReject: () => void
}) {
  const scanOpen = isScanOpen(exam.status)
  const [filter, setFilter] = useState<Filter>("problems")
  const [batch, setBatch] = useState(initialBatch)
  const [picking, setPicking] = useState<ReviewItem | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [conflict, setConflict] = useState<{ item: ReviewItem; student: ScopeStudent; message: string } | null>(null)

  const inBatch = useMemo(() => (batch ? items.filter((i) => i.batchExternalId === batch) : items), [items, batch])
  const problems = inBatch.filter(isProblem)
  const unresolved = items.filter(isUnresolved).length
  const codeCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of inBatch) for (const c of i.errorCodes) m.set(c, (m.get(c) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [inBatch])

  const visible = useMemo(() => {
    if (filter === "all") return inBatch
    if (filter === "problems") return inBatch.filter(isProblem)
    if (filter === "unresolved") return inBatch.filter(isUnresolved)
    const code = filter.slice(5)
    return inBatch.filter((i) => i.errorCodes.includes(code))
  }, [inBatch, filter])

  const avg = averageNet(exam.results)

  const assign = async (item: ReviewItem, student: ScopeStudent, force: boolean) => {
    setAssigning(true)
    try {
      const res = await fetch(`/api/exams/${exam.id}/scan-batches/${item.batchExternalId}/items/${item.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ studentId: student.id, force }),
      })
      const data = await readJson<{ error?: string; needsConfirm?: boolean }>(res)
      // Öğrencinin başka kağıttan sonucu varsa onay iste; onaylanırsa o kağıt eşleşmesiz kalır
      if (res.status === 409 && data.needsConfirm) {
        setPicking(null)
        setConflict({ item, student, message: data.error ?? "Bu öğrencinin başka bir kağıttan sonucu var." })
        return
      }
      if (!res.ok) {
        notify(data.error ?? "Eşleştirilemedi", "error")
        return
      }
      notify(`Kağıt ${student.firstName} ${student.lastName} ile eşleştirildi ve puanlandı.`, "success")
      setPicking(null)
      setConflict(null)
      await reload()
    } finally {
      setAssigning(false)
    }
  }

  return (
    <div className="space-y-4">
      <Section
        title="Kontrol"
        description={
          exam.status === "IN_REVIEW"
            ? "Sorunlu kağıtları eşleştirin; her şey tamamsa yayınlayın."
            : "Okutulan kağıtlar ve eşleşme durumları."
        }
        actions={
          exam.status === "IN_REVIEW" && (
            <>
              <Button size="sm" variant="outline" className="text-red-600" onClick={onReject}>
                <XCircle className="h-4 w-4" /> Reddet
              </Button>
              <Button size="sm" className={PRIMARY_BTN} onClick={onPublish}>
                <Send className="h-4 w-4" /> Yayınla
              </Button>
            </>
          )
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatBox label="sonuç" value={exam.results.length} tone="purple" />
          <StatBox label="okutulan kağıt" value={items.length} />
          <StatBox label="eşleşmeyen kağıt" value={unresolved} tone={unresolved ? "red" : "green"} />
          <StatBox label="ortalama net" value={avg != null ? avg.toFixed(2) : "—"} />
        </div>
      </Section>

      <Section
        title="Kağıtlar"
        actions={
          exam.scanBatches.length > 1 && (
            <select
              className="h-9 max-w-[220px] rounded-xl border border-gray-200 bg-white px-2 text-sm"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              aria-label="Okutma"
            >
              <option value="">Tüm okutmalar</option>
              {exam.scanBatches.map((b) => (
                <option key={b.id} value={b.externalBatchId}>
                  {new Date(b.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })} · {b._count.items} kağıt
                </option>
              ))}
            </select>
          )
        }
      >
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {(
            [
              ["problems", `Sorunlu kağıtlar (${problems.length})`],
              ["unresolved", `Eşleşmeyen (${inBatch.filter(isUnresolved).length})`],
              ["all", `Tümü (${inBatch.length})`],
            ] as const
          ).map(([id, label]) => (
            <FilterChip key={id} active={filter === id} onClick={() => setFilter(id)}>
              {label}
            </FilterChip>
          ))}
          {codeCounts.map(([code, n]) => (
            <FilterChip key={code} active={filter === `code:${code}`} onClick={() => setFilter(`code:${code}`)}>
              {ERROR_LABELS[code] ?? code} ({n})
            </FilterChip>
          ))}
        </div>

        {itemsLoading ? (
          <div className="flex justify-center p-6">
            <Loader2 className="h-6 w-6 animate-spin text-purple-600" />
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-lg bg-green-50 p-4 text-center text-sm text-green-800">
            {items.length === 0 ? "Henüz okutulan kağıt yok." : filter === "all" ? "Kağıt yok." : "Bu filtrede kağıt yok."}
          </p>
        ) : (
          <ul className="max-h-[32rem] divide-y overflow-y-auto rounded-lg border">
            {visible.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "grid gap-2 p-3 text-sm sm:grid-cols-[40px_1fr_1.2fr_40px_1.4fr] sm:items-center",
                  isUnresolved(item) && "bg-red-50/50"
                )}
              >
                <span className="hidden text-gray-400 sm:block">{item.itemIndex + 1}</span>
                <span className="min-w-0">
                  <span className="block truncate text-gray-900">
                    <span className="mr-1 text-gray-400 sm:hidden">#{item.itemIndex + 1}</span>
                    {item.studentNameRaw || "—"}
                  </span>
                  <span className="text-xs text-gray-400 sm:hidden">Formdaki ad · Kitapçık {item.bookletVariant ?? "—"}</span>
                </span>
                <span className="min-w-0">
                  {scanOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        loadScopeStudents()
                        setPicking(item)
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left",
                        item.student ? "border-gray-200 bg-white hover:border-purple-300" : "border-red-200 bg-white text-red-700 hover:border-red-400"
                      )}
                    >
                      <span className="truncate">{item.student ? `${item.student.firstName} ${item.student.lastName}` : "Öğrenci seçin…"}</span>
                      <Link2 className="h-4 w-4 shrink-0 text-gray-400" />
                    </button>
                  ) : item.student ? (
                    `${item.student.firstName} ${item.student.lastName}`
                  ) : (
                    <span className="text-red-700">Eşleşmedi</span>
                  )}
                </span>
                <span className="hidden text-gray-600 sm:block">{item.bookletVariant ?? "—"}</span>
                <span>
                  {item.matchStatus === "MANUAL" ? (
                    <span className="text-xs text-indigo-700">Elle eşleştirildi</span>
                  ) : (
                    <ErrorChips codes={item.errorCodes} />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Sonuçlar (${exam.results.length})`}>
        <ResultsTable exam={exam} />
      </Section>

      {picking && (
        <StudentPickerDialog
          key={picking.id}
          open
          onOpenChange={(o) => !o && setPicking(null)}
          students={scopeStudents}
          loading={scopeLoading}
          nameOnForm={picking.studentNameRaw}
          currentId={picking.student?.id ?? null}
          busy={assigning}
          onPick={(s) => void assign(picking, s, false)}
        />
      )}

      <ConfirmDialog
        open={!!conflict}
        onOpenChange={(o) => !o && setConflict(null)}
        title="Öğrencinin başka kağıdı var"
        description={conflict?.message}
        confirmLabel="Yine de bağla"
        busy={assigning}
        onConfirm={() => conflict && void assign(conflict.item, conflict.student, true)}
      >
        <p className="text-sm text-gray-600">Devam ederseniz diğer kağıt eşleşmesiz listeye düşer.</p>
      </ConfirmDialog>
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium",
        active ? "border-purple-600 bg-purple-600 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-purple-300"
      )}
    >
      {children}
    </button>
  )
}
