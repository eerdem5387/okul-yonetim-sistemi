"use client"
import { notify } from "@/lib/notify"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowRight, Calendar, FileText, Loader2, Plus, Search, Trash2, Users } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sidebar } from "@/components/layout/sidebar"
import { hasAnyModulePermission } from "@/lib/permissions/access"
import { fetchPermissionsMe } from "@/lib/permissions/client"
import { cn } from "@/lib/utils"
import { ExamProgressCompact } from "@/components/exams/exam-progress"
import { ConfirmDialog } from "@/components/exams/confirm-dialog"
import { NewExamWizard, type ClassOption } from "@/components/exams/new-exam-wizard"
import { computeNextAction, computeSteps, type LifecycleInput } from "@/components/exams/lifecycle"
import {
  canAccessExamPages,
  EXAM_TYPE_LABELS,
  getAuthHeaders,
  PRIMARY_BTN,
  readJson,
  STATUS_COLORS,
  STATUS_LABELS,
  type ScanTemplate,
} from "@/components/exams/shared"

interface ExamListItem {
  id: string
  name: string
  examType: string
  examDate: string
  status: string
  grade: number | null
  classId: string | null
  expectedParticipantCount: number | null
  class?: { id: string; name: string; grade: number; section: string } | null
  scanTemplate?: { id: string; label: string; questionCount: number } | null
  _count?: { results: number; questions: number; scanBatches: number }
  resultCount?: number
  unresolvedCount?: number
  readiness?: LifecycleInput["readiness"]
}

type StatusFilter = "all" | "prep" | "scan" | "review" | "published" | "archived"

const STATUS_GROUPS: Array<{ id: StatusFilter; label: string; match: (s: string) => boolean }> = [
  { id: "all", label: "Tümü", match: (s) => s !== "ARCHIVED" },
  { id: "prep", label: "Hazırlanıyor", match: (s) => s === "DRAFT" || s === "CONFIGURED" },
  { id: "scan", label: "Okutmaya açık", match: (s) => s === "READY_FOR_SCAN" || s === "SCANNING" },
  { id: "review", label: "Kontrolde", match: (s) => s === "IN_REVIEW" },
  { id: "published", label: "Yayında", match: (s) => s === "PUBLISHED" },
  { id: "archived", label: "Arşiv", match: (s) => s === "ARCHIVED" },
]

const SELECT = "h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100"

function lifecycleOf(exam: ExamListItem): LifecycleInput {
  return {
    status: exam.status,
    hasTemplate: !!exam.scanTemplate,
    readiness: exam.readiness ?? null,
    batchCount: exam._count?.scanBatches ?? 0,
    resultCount: exam.resultCount ?? exam._count?.results ?? 0,
    unresolvedCount: exam.unresolvedCount ?? 0,
  }
}

const normalize = (s: string) => s.toLocaleLowerCase("tr-TR")

export default function RehberlikSinavlarPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [exams, setExams] = useState<ExamListItem[]>([])
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [templates, setTemplates] = useState<ScanTemplate[]>([])
  const [wizardOpen, setWizardOpen] = useState(false)
  const [wizardKey, setWizardKey] = useState(0)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [query, setQuery] = useState("")
  const [typeFilter, setTypeFilter] = useState("")
  const [scopeFilter, setScopeFilter] = useState("")
  const [toDelete, setToDelete] = useState<ExamListItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const role = localStorage.getItem("auth_role")
    const token = localStorage.getItem("auth_token")
    if (!token) {
      router.push("/login")
      return
    }
    const load = () => {
      void fetchExams()
      void fetchClasses()
      void fetchTemplates()
    }
    if (canAccessExamPages(role)) {
      load()
      return
    }
    void fetchPermissionsMe({ redirectOn401: false }).then((me) => {
      if (me && hasAnyModulePermission(me.permissions, "exams")) {
        load()
        return
      }
      router.push("/")
    })
  }, [router])

  const fetchExams = async () => {
    try {
      const res = await fetch("/api/exams", { headers: getAuthHeaders() })
      if (res.ok) {
        const data = await readJson<{ exams?: ExamListItem[] }>(res)
        setExams(data.exams ?? [])
      } else {
        notify("Sınavlar alınamadı", "error")
      }
    } catch (error) {
      console.error("Error fetching exams:", error)
      notify("Sınavlar alınamadı", "error")
    } finally {
      setLoading(false)
    }
  }

  const fetchClasses = async () => {
    try {
      const res = await fetch("/api/classes")
      if (res.ok) {
        const data = await readJson<{ classes?: ClassOption[] }>(res)
        setClasses(data.classes ?? [])
      }
    } catch (error) {
      console.error("Error fetching classes:", error)
    }
  }

  const fetchTemplates = async () => {
    try {
      const res = await fetch("/api/exam-scan-templates", { headers: getAuthHeaders() })
      if (res.ok) {
        const data = await readJson<{ templates?: ScanTemplate[] }>(res)
        setTemplates(data.templates ?? [])
      }
    } catch (error) {
      console.error("Error fetching templates:", error)
    }
  }

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: 0, prep: 0, scan: 0, review: 0, published: 0, archived: 0 }
    for (const e of exams) for (const g of STATUS_GROUPS) if (g.match(e.status)) c[g.id]++
    return c
  }, [exams])

  const gradeOptions = useMemo(() => {
    const set = new Set<number>()
    for (const e of exams) if (e.grade != null) set.add(e.grade)
    for (const c of classes) set.add(c.grade)
    return [...set].sort((a, b) => a - b)
  }, [exams, classes])

  const filtered = useMemo(() => {
    const group = STATUS_GROUPS.find((g) => g.id === statusFilter)!
    const q = normalize(query.trim())
    return exams.filter((e) => {
      if (!group.match(e.status)) return false
      if (typeFilter && e.examType !== typeFilter) return false
      if (scopeFilter.startsWith("g:") && String(e.grade ?? e.class?.grade ?? "") !== scopeFilter.slice(2)) return false
      if (scopeFilter.startsWith("c:") && e.classId !== scopeFilter.slice(2)) return false
      if (q && !normalize(`${e.name} ${e.class?.name ?? ""} ${e.scanTemplate?.label ?? ""}`).includes(q)) return false
      return true
    })
  }, [exams, statusFilter, query, typeFilter, scopeFilter])

  const handleDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/exams/${toDelete.id}`, { method: "DELETE", headers: getAuthHeaders() })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) {
        notify(data.error || "Sınav silinemedi", "error")
        return
      }
      setExams((prev) => prev.filter((e) => e.id !== toDelete.id))
      notify("Sınav silindi.", "success")
      setToDelete(null)
    } catch (error) {
      console.error("Error deleting exam:", error)
      notify("Sınav silinirken bir hata oluştu", "error")
    } finally {
      setDeleting(false)
    }
  }

  const hasFilters = !!(query || typeFilter || scopeFilter)

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 overflow-y-auto">
        <div className="container mx-auto space-y-5 px-4 py-6 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 sm:text-3xl">
                <FileText className="h-7 w-7 text-purple-600 sm:h-8 sm:w-8" />
                Sınav Yönetimi
              </h1>
              <p className="mt-1 text-sm text-gray-600">Optik sınav tanımı, okutma, kontrol ve yayın</p>
            </div>
            <Button
              className={PRIMARY_BTN}
              onClick={() => {
                setWizardKey((k) => k + 1)
                setWizardOpen(true)
              }}
            >
              <Plus className="h-4 w-4" />
              Yeni sınav
            </Button>
          </div>

          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div className="flex min-w-max gap-2" role="tablist" aria-label="Durum">
              {STATUS_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === g.id}
                  onClick={() => setStatusFilter(g.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition",
                    statusFilter === g.id
                      ? "border-purple-600 bg-purple-600 text-white"
                      : "border-gray-200 bg-white text-gray-700 hover:border-purple-300"
                  )}
                >
                  {g.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-xs",
                      statusFilter === g.id ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
                    )}
                  >
                    {counts[g.id]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_160px_200px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <Input
                className="pl-9"
                placeholder="Sınav ara…"
                aria-label="Sınav ara"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <select className={SELECT} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Tür">
                <option value="">Tüm türler</option>
                {Object.entries(EXAM_TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <select className={SELECT} value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)} aria-label="Sınıf">
                <option value="">Tüm sınıflar</option>
                {gradeOptions.length > 0 && (
                  <optgroup label="Düzey">
                    {gradeOptions.map((g) => (
                      <option key={g} value={`g:${g}`}>
                        {g}. sınıflar
                      </option>
                    ))}
                  </optgroup>
                )}
                {classes.length > 0 && (
                  <optgroup label="Sınıf">
                    {classes.map((c) => (
                      <option key={c.id} value={`c:${c.id}`}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
          ) : filtered.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center">
                <FileText className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                {exams.length === 0 ? (
                  <>
                    <h3 className="text-lg font-semibold text-gray-900">Henüz sınav yok</h3>
                    <p className="mt-1 text-sm text-gray-600">İlk sınavı oluşturup optik formunu tanımlayın.</p>
                  </>
                ) : (
                  <>
                    <h3 className="text-lg font-semibold text-gray-900">Bu filtreye uyan sınav yok</h3>
                    {hasFilters && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3"
                        onClick={() => {
                          setQuery("")
                          setTypeFilter("")
                          setScopeFilter("")
                        }}
                      >
                        Filtreleri temizle
                      </Button>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          ) : (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filtered.map((exam) => (
                <li key={exam.id} className="min-w-0">
                  <ExamCard exam={exam} onDelete={() => setToDelete(exam)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <NewExamWizard
        key={wizardKey}
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        classes={classes}
        templates={templates}
        onCreated={(id, step) => {
          setWizardOpen(false)
          router.push(`/rehberlik/sinavlar/${id}?adim=${step}`)
        }}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Sınav silinsin mi?"
        description={
          <>
            <strong>{toDelete?.name}</strong> sınavının dersleri, kazanımları, soruları ve okutma kayıtları da silinir. Bu işlem geri
            alınamaz.
          </>
        }
        confirmLabel="Sınavı sil"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}

function ExamCard({ exam, onDelete }: { exam: ExamListItem; onDelete: () => void }) {
  const input = lifecycleOf(exam)
  const steps = computeSteps(input)
  const next = computeNextAction(input)
  const results = input.resultCount
  const expected = exam.expectedParticipantCount
  const pct = expected ? Math.min(100, Math.round((results / expected) * 100)) : null
  const scope = exam.class ? exam.class.name : exam.grade ? `${exam.grade}. sınıflar` : "Tüm okul"
  const href = `/rehberlik/sinavlar/${exam.id}`

  return (
    <Card className="h-full shadow-sm hover:shadow-md">
      <CardContent className="flex h-full flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={href} className="block truncate text-base font-semibold text-gray-900 hover:text-purple-700 sm:text-lg">
              {exam.name}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 sm:text-sm">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_COLORS[exam.status])}>
                {STATUS_LABELS[exam.status] ?? exam.status}
              </span>
              <span>{EXAM_TYPE_LABELS[exam.examType] ?? exam.examType}</span>
              <span className="flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(exam.examDate).toLocaleDateString("tr-TR")}
              </span>
              <span>{scope}</span>
            </div>
          </div>
          {exam.status !== "PUBLISHED" && exam.status !== "ARCHIVED" && (
            <button
              type="button"
              onClick={onDelete}
              className="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
              aria-label={`${exam.name} sınavını sil`}
              title="Sınavı sil"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        <ExamProgressCompact steps={steps} />

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex items-center gap-1.5 text-gray-700">
              <Users className="h-4 w-4 text-purple-500" />
              <span>
                <strong>{results}</strong>
                {expected ? ` / ${expected}` : ""} sonuç
              </span>
              {input.unresolvedCount > 0 && (
                <span className="ml-1 rounded bg-red-50 px-1.5 text-xs text-red-700">{input.unresolvedCount} eşleşmedi</span>
              )}
            </div>
            {pct != null && (
              <div className="mt-1.5 h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-purple-500" style={{ width: `${pct}%` }} />
              </div>
            )}
            <p className="mt-1 truncate text-xs text-gray-500" title={next.text}>
              {next.text}
            </p>
          </div>
          <Link href={`${href}?adim=${next.step}`} className="w-full sm:w-auto">
            <Button size="sm" className={cn("w-full sm:w-auto", next.tone === "done" ? "" : PRIMARY_BTN)} variant={next.tone === "done" ? "outline" : "default"}>
              {next.cta}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}
