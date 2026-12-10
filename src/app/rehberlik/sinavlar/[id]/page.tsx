"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Info, Loader2, Trash2 } from "lucide-react"
import { Sidebar } from "@/components/layout/sidebar"
import { hasAnyModulePermission } from "@/lib/permissions/access"
import { fetchPermissionsMe } from "@/lib/permissions/client"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ExamStepBar } from "@/components/exams/exam-progress"
import { ConfirmDialog, StatBox } from "@/components/exams/confirm-dialog"
import { FormStep } from "@/components/exams/form-step"
import { AnswerKeyStep } from "@/components/exams/answer-key-step"
import { OutcomesStep } from "@/components/exams/outcomes-step"
import { ScanStep } from "@/components/exams/scan-step"
import { ReviewStep, isUnresolved, type ReviewItem } from "@/components/exams/review-step"
import { PublishStep } from "@/components/exams/publish-step"
import { LockedNotice } from "@/components/exams/step-shell"
import { averageNet } from "@/components/exams/results-table"
import {
  computeNextAction,
  computeSteps,
  currentStep,
  STEP_ORDER,
  type LifecycleInput,
  type NextAction,
  type StepId,
} from "@/components/exams/lifecycle"
import {
  canAccessExamPages,
  EXAM_TYPE_LABELS,
  getAuthHeaders,
  PRIMARY_BTN,
  readJson,
  STATUS_COLORS,
  STATUS_LABELS,
  type BatchItem,
  type ExamDetail,
  type Readiness,
  type ScanTemplate,
  type ScopeStudent,
} from "@/components/exams/shared"

const BANNER_TONES: Record<NextAction["tone"], string> = {
  info: "border-purple-200 bg-purple-50 text-purple-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  success: "border-green-200 bg-green-50 text-green-900",
  done: "border-gray-200 bg-white text-gray-800",
}

export default function ExamDetailPage() {
  const params = useParams()
  const router = useRouter()
  const examId = params.id as string

  const [loading, setLoading] = useState(true)
  const [exam, setExam] = useState<ExamDetail | null>(null)
  const [readiness, setReadiness] = useState<Readiness | null>(null)
  const [templates, setTemplates] = useState<ScanTemplate[]>([])
  const [items, setItems] = useState<ReviewItem[]>([])
  const [itemsLoading, setItemsLoading] = useState(false)
  const [scopeStudents, setScopeStudents] = useState<ScopeStudent[]>([])
  const [scopeLoading, setScopeLoading] = useState(false)
  const [active, setActive] = useState<StepId | null>(null)
  const [reviewBatch, setReviewBatch] = useState("")
  const [markingReady, setMarkingReady] = useState(false)
  const [dialog, setDialog] = useState<"publish" | "reject" | "delete" | null>(null)
  const [dialogBusy, setDialogBusy] = useState(false)
  const requestedStep = useRef<StepId | null>(null)

  const loadItems = useCallback(
    async (batches: ExamDetail["scanBatches"]) => {
      if (!batches.length) {
        setItems([])
        return
      }
      setItemsLoading(true)
      try {
        const all = await Promise.all(
          batches.map(async (b) => {
            const res = await fetch(`/api/exams/${examId}/scan-batches/${b.externalBatchId}`, { headers: getAuthHeaders() })
            const data = await readJson<{ batch?: { items: BatchItem[] } }>(res)
            return (data.batch?.items ?? []).map((i) => ({ ...i, batchExternalId: b.externalBatchId, batchCreatedAt: b.createdAt }))
          })
        )
        setItems(all.flat())
      } catch (e) {
        console.error("Error loading scan items:", e)
      } finally {
        setItemsLoading(false)
      }
    },
    [examId]
  )

  const fetchExam = useCallback(async () => {
    const res = await fetch(`/api/exams/${examId}`, { headers: getAuthHeaders() })
    if (!res.ok) {
      notify(res.status === 404 ? "Sınav bulunamadı" : "Sınav alınamadı", "error")
      return
    }
    const data = await readJson<{ exam: ExamDetail; readiness: Readiness }>(res)
    setExam(data.exam)
    setReadiness(data.readiness)
    await loadItems(data.exam.scanBatches)
  }, [examId, loadItems])

  useEffect(() => {
    const role = localStorage.getItem("auth_role")
    const token = localStorage.getItem("auth_token")
    if (!token) {
      router.push("/login")
      return
    }
    const q = new URLSearchParams(window.location.search).get("adim")
    if (q && (STEP_ORDER as string[]).includes(q)) requestedStep.current = q as StepId
    const load = () => {
      void Promise.all([
        fetchExam(),
        fetch("/api/exam-scan-templates", { headers: getAuthHeaders() })
          .then((r) => readJson<{ templates?: ScanTemplate[] }>(r))
          .then((d) => setTemplates(d.templates ?? [])),
      ]).finally(() => setLoading(false))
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
  }, [fetchExam, router])

  const unresolvedCount = useMemo(() => items.filter(isUnresolved).length, [items])

  const lifecycle: LifecycleInput | null = useMemo(
    () =>
      exam
        ? {
            status: exam.status,
            hasTemplate: !!exam.scanTemplate,
            readiness,
            batchCount: exam.scanBatches.length,
            resultCount: exam.results.length,
            unresolvedCount,
          }
        : null,
    [exam, readiness, unresolvedCount]
  )
  const steps = useMemo(() => (lifecycle ? computeSteps(lifecycle) : []), [lifecycle])
  const next = lifecycle ? computeNextAction(lifecycle) : null

  // İlk yüklemede adresdeki ?adim= ya da şu anki adım açılır
  useEffect(() => {
    if (!exam || active) return
    setActive(requestedStep.current ?? currentStep(steps))
  }, [exam, active, steps])

  const goTo = useCallback((step: StepId) => {
    setActive(step)
    const url = new URL(window.location.href)
    url.searchParams.set("adim", step)
    window.history.replaceState(null, "", url.toString())
  }, [])

  const loadScopeStudents = () => {
    if (scopeStudents.length || scopeLoading) return
    setScopeLoading(true)
    fetch(`/api/exams/${examId}/students`, { headers: getAuthHeaders() })
      .then((r) => readJson<{ students?: ScopeStudent[] }>(r))
      .then((d) => setScopeStudents(d.students ?? []))
      .catch(() => notify("Öğrenci listesi alınamadı", "error"))
      .finally(() => setScopeLoading(false))
  }

  const markReady = async () => {
    if (!exam) return
    setMarkingReady(true)
    try {
      // Dersler elle eklendiyse sınav taslakta kalmış olabilir; okutmaya geçiş "yapılandırıldı"dan yapılır
      if (exam.status === "DRAFT") {
        await fetch(`/api/exams/${examId}`, {
          method: "PUT",
          headers: getAuthHeaders(),
          body: JSON.stringify({ status: "CONFIGURED" }),
        })
      }
      const res = await fetch(`/api/exams/${examId}/ready`, { method: "POST", headers: getAuthHeaders() })
      const data = await readJson<{ error?: string; readiness?: { issues?: string[] } }>(res)
      if (!res.ok) {
        notify((data.error ?? "Okutmaya açılamadı") + (data.readiness?.issues?.length ? `: ${data.readiness.issues.join(" ")}` : ""), "error")
      } else {
        notify("Sınav okutmaya açıldı. Optik okuyucu dosyasını yükleyebilirsiniz.", "success")
        goTo("okutma")
      }
      await fetchExam()
    } finally {
      setMarkingReady(false)
    }
  }

  const publish = async () => {
    setDialogBusy(true)
    try {
      const res = await fetch(`/api/exams/${examId}/publish`, { method: "POST", headers: getAuthHeaders() })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) notify(data.error ?? "Yayınlanamadı", "error")
      else {
        notify("Sonuçlar yayınlandı.", "success")
        goTo("yayin")
      }
      setDialog(null)
      await fetchExam()
    } finally {
      setDialogBusy(false)
    }
  }

  const reject = async () => {
    setDialogBusy(true)
    try {
      const res = await fetch(`/api/exams/${examId}/publish`, { method: "DELETE", headers: getAuthHeaders() })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) notify(data.error ?? "Okutmalar silinemedi", "error")
      else {
        notify("Okutmalar ve sonuçlar silindi. Dosyaları yeniden yükleyebilirsiniz.", "success")
        goTo("okutma")
      }
      setDialog(null)
      await fetchExam()
    } finally {
      setDialogBusy(false)
    }
  }

  const deleteExam = async () => {
    setDialogBusy(true)
    try {
      const res = await fetch(`/api/exams/${examId}`, { method: "DELETE", headers: getAuthHeaders() })
      const data = await readJson<{ error?: string }>(res)
      if (!res.ok) {
        notify(data.error ?? "Sınav silinemedi", "error")
        return
      }
      notify("Sınav silindi.", "success")
      router.push("/rehberlik/sinavlar")
    } catch {
      notify("Sınav silinirken bir hata oluştu", "error")
    } finally {
      setDialogBusy(false)
    }
  }

  if (loading || !exam || !next || !active) {
    return (
      <div className="flex h-screen">
        <Sidebar />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
        </div>
      </div>
    )
  }

  const activeInfo = steps.find((s) => s.id === active)
  const scope = exam.class ? exam.class.name : exam.grade ? `${exam.grade}. sınıflar` : "Tüm okul"
  const baseQuestionCount = exam.questions.filter((q) => !q.bookletVariant || q.bookletVariant === "A").length
  const avg = averageNet(exam.results)

  const runNext = () => {
    if (next.action === "markReady") void markReady()
    else if (next.action === "publish") setDialog("publish")
    else goTo(next.step)
  }

  const renderStep = () => {
    // Kontrol ve Yayın adımları kilitliyken yalnızca nedeni gösterilir; diğer adımlar salt okunur açılır
    if (activeInfo?.state === "locked" && (active === "kontrol" || active === "anahtar" || active === "kazanim")) {
      return <LockedNotice reason={activeInfo.note ?? "Bu adım henüz açılmadı."} onGo={() => goTo(currentStep(steps))} />
    }
    switch (active) {
      case "form":
        return (
          <FormStep
            exam={exam}
            readiness={readiness}
            templates={templates}
            onTemplatesChange={setTemplates}
            reload={fetchExam}
            onDone={() => goTo("anahtar")}
          />
        )
      case "anahtar":
        return <AnswerKeyStep exam={exam} reload={fetchExam} />
      case "kazanim":
        return <OutcomesStep exam={exam} reload={fetchExam} />
      case "okutma":
        return (
          <ScanStep
            exam={exam}
            readiness={readiness}
            reload={fetchExam}
            onMarkReady={() => void markReady()}
            markingReady={markingReady}
            onGoTo={goTo}
            onGoToReview={(batch) => {
              setReviewBatch(batch ?? "")
              goTo("kontrol")
            }}
          />
        )
      case "kontrol":
        return (
          <ReviewStep
            key={reviewBatch}
            exam={exam}
            items={items}
            itemsLoading={itemsLoading}
            initialBatch={reviewBatch}
            scopeStudents={scopeStudents}
            scopeLoading={scopeLoading}
            loadScopeStudents={loadScopeStudents}
            reload={fetchExam}
            onPublish={() => setDialog("publish")}
            onReject={() => setDialog("reject")}
          />
        )
      case "yayin":
        return (
          <PublishStep
            exam={exam}
            unresolvedCount={unresolvedCount}
            lockedReason={activeInfo?.note}
            onPublish={() => setDialog("publish")}
            onReject={() => setDialog("reject")}
            onGoToReview={() => goTo("kontrol")}
          />
        )
    }
  }

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 overflow-y-auto">
        <div className="container mx-auto space-y-4 px-4 py-5 sm:px-6">
          <div className="flex items-start gap-3">
            <Link href="/rehberlik/sinavlar" aria-label="Sınav listesine dön">
              <Button variant="outline" size="icon" className="h-9 w-9">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold text-gray-900 sm:text-2xl">{exam.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 sm:text-sm">
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_COLORS[exam.status])}>
                  {STATUS_LABELS[exam.status] ?? exam.status}
                </span>
                <span>{EXAM_TYPE_LABELS[exam.examType] ?? exam.examType}</span>
                <span>{new Date(exam.examDate).toLocaleDateString("tr-TR")}</span>
                <span>{scope}</span>
                <span>{baseQuestionCount} soru</span>
                <span>
                  {exam.results.length}
                  {exam.expectedParticipantCount ? ` / ${exam.expectedParticipantCount}` : ""} sonuç
                </span>
                <span className="text-gray-400">v{exam.definitionVersion}</span>
              </div>
            </div>
            {exam.status !== "PUBLISHED" && exam.status !== "ARCHIVED" && (
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 text-gray-400 hover:bg-red-50 hover:text-red-600"
                onClick={() => setDialog("delete")}
                aria-label="Sınavı sil"
                title="Sınavı sil"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div
            className={cn(
              "flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
              BANNER_TONES[next.tone]
            )}
            role="status"
          >
            <div className="flex min-w-0 items-start gap-3">
              {next.tone === "warning" ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              ) : next.tone === "success" || next.tone === "done" ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              ) : (
                <Info className="mt-0.5 h-5 w-5 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide opacity-70">Sıradaki adım</p>
                <p className="text-sm font-medium">{next.text}</p>
              </div>
            </div>
            {!(next.step === active && !next.action) && (
              <Button
                className={cn("w-full shrink-0 sm:w-auto", next.tone === "done" ? "" : PRIMARY_BTN)}
                variant={next.tone === "done" ? "outline" : "default"}
                onClick={runNext}
                disabled={markingReady}
              >
                {markingReady && next.action === "markReady" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {next.cta}
                {!next.action && <ArrowRight className="h-4 w-4" />}
              </Button>
            )}
          </div>

          <ExamStepBar steps={steps} active={active} onSelect={goTo} />

          {renderStep()}
        </div>
      </div>

      <ConfirmDialog
        open={dialog === "publish"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Sonuçlar yayınlansın mı?"
        description="Yayınlanınca sonuçlar veli ve öğretmenlere görünür; cevap anahtarı kilitlenir."
        confirmLabel="Yayınla"
        busy={dialogBusy}
        onConfirm={() => void publish()}
      >
        <div className="grid grid-cols-3 gap-2">
          <StatBox label="sonuç" value={exam.results.length} tone="purple" />
          <StatBox label="eşleşmeyen kağıt" value={unresolvedCount} tone={unresolvedCount ? "red" : "green"} />
          <StatBox label="ortalama net" value={avg != null ? avg.toFixed(2) : "—"} />
        </div>
        {unresolvedCount > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {unresolvedCount} kağıt hiçbir öğrenciye bağlanmadı; bu kağıtların sonuçları yayına girmez.
          </p>
        )}
        {exam.expectedParticipantCount != null && exam.results.length < exam.expectedParticipantCount && (
          <p className="mt-2 text-sm text-gray-600">
            Beklenen katılım {exam.expectedParticipantCount}; {exam.expectedParticipantCount - exam.results.length} öğrencinin sonucu yok.
          </p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "reject"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Okutmalar reddedilsin mi?"
        description="Tüm okutmalar ve onlardan gelen sonuçlar silinir; sınav yeniden okutmaya açılır."
        confirmLabel="Tümünü sil ve baştan başla"
        tone="danger"
        busy={dialogBusy}
        onConfirm={() => void reject()}
      >
        <div className="grid grid-cols-3 gap-2">
          <StatBox label="silinecek sonuç" value={exam.results.length} tone="red" />
          <StatBox label="okutma" value={exam.scanBatches.length} />
          <StatBox label="ortalama net" value={avg != null ? avg.toFixed(2) : "—"} />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Sınav silinsin mi?"
        description={
          <>
            <strong>{exam.name}</strong> sınavının dersleri, kazanımları, soruları ve okutma kayıtları da silinir. Bu işlem geri alınamaz.
          </>
        }
        confirmLabel="Sınavı sil"
        tone="danger"
        busy={dialogBusy}
        onConfirm={() => void deleteExam()}
      />
    </div>
  )
}
