"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, CalendarClock, Check, Loader2, Pencil, Plus, Undo2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  PARENT_RELATION_LABELS,
  timeTR,
  weekRange,
  type AppointmentDto,
  type AppointmentStatus,
  type AppointmentsResponse,
} from "@/lib/renewal-appointments/rules"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"
import { matchStudents } from "@/lib/students/match"
import { cn } from "@/lib/utils"
import { AppointmentDialog, type DialogTarget } from "./AppointmentDialog"
import { ResultDialog, type ResultTarget } from "./ResultDialog"
import { PhoneLink, ResultLines, STATUS_STYLE, dayTitle, filterClass } from "./shared"

type Tab = "appointments" | "waiting"
type Range = "today" | "week" | "all"
/** "active" = iptaller dışındaki tüm randevular */
type StatusFilter = AppointmentStatus | "active"

const shortDay = (at: string) => new Date(at).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" })

export default function AppointmentsView() {
  const router = useRouter()
  const [data, setData] = useState<AppointmentsResponse | null>(null)
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState("")
  const [dialog, setDialog] = useState<DialogTarget | null>(null)
  const [resultFor, setResultFor] = useState<ResultTarget | null>(null)
  const [tab, setTab] = useState<Tab>("appointments")
  const [range, setRange] = useState<Range>("week")
  const [status, setStatus] = useState<StatusFilter>("active")
  const [mine, setMine] = useState(false)
  const [query, setQuery] = useState("")
  const [grade, setGrade] = useState("")

  const load = useCallback(async () => {
    try {
      setData(await istek<AppointmentsResponse>("/api/renewal-appointments"))
      setError("")
    } catch (e) {
      setError(hataMesaji(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const enterResult = (a: AppointmentDto, result: ResultTarget["result"], followUp = false) =>
    setResultFor({ url: `/api/renewal-appointments/${a.id}`, result, followUp, appointment: a })

  const undoResult = async (a: AppointmentDto) => {
    if (a.resultNote && !window.confirm("Randevu yeniden planlandı olacak ve yazılan not silinecek. Devam edilsin mi?")) return
    setBusyId(a.id)
    try {
      await istek(`/api/renewal-appointments/${a.id}`, "PATCH", { status: "PLANLANDI" })
      await load()
    } catch (e) {
      notify(hataMesaji(e), "error")
    } finally {
      setBusyId("")
    }
  }

  const show = (nextTab: Tab, nextRange: Range = "all", nextStatus: StatusFilter = "active") => {
    setTab(nextTab)
    setRange(nextRange)
    setStatus(nextStatus)
    setMine(false)
    setQuery("")
    setGrade("")
  }

  if (!data) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6">
        {error ? (
          <>
            <p className="text-sm text-red-700">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Yeniden dene
            </Button>
          </>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Yükleniyor" />
        )}
      </div>
    )
  }

  const { appointments, waiting, period, hosts } = data
  const now = Date.now()
  const today = isoDateTR()
  const week = weekRange(today)

  const cards: { label: string; value: number; active: boolean; onClick: () => void }[] = [
    {
      label: "Bugünkü randevu",
      value: appointments.filter((a) => a.status !== "IPTAL" && isoDateTR(a.appointmentAt) === today).length,
      active: tab === "appointments" && range === "today" && status === "active",
      onClick: () => show("appointments", "today"),
    },
    {
      label: "Planlanan randevu",
      value: appointments.filter((a) => a.status === "PLANLANDI").length,
      active: tab === "appointments" && range === "all" && status === "PLANLANDI",
      onClick: () => show("appointments", "all", "PLANLANDI"),
    },
    {
      label: "Gelmeyen",
      value: appointments.filter((a) => a.status === "GELMEDI").length,
      active: tab === "appointments" && range === "all" && status === "GELMEDI",
      onClick: () => show("appointments", "all", "GELMEDI"),
    },
    { label: "Randevusuz öğrenci", value: waiting.length, active: tab === "waiting", onClick: () => show("waiting") },
  ]

  const inGrade = (x: { grade: string }) => !grade || String(parseStudentGradeLevel(x.grade)) === grade
  const inFilter = appointments.filter((a) => {
    if (!inGrade(a)) return false
    const day = isoDateTR(a.appointmentAt)
    if (range === "today" && day !== today) return false
    if (range === "week" && (day < week.from || day > week.to)) return false
    if (status === "active" ? a.status === "IPTAL" : a.status !== status) return false
    return !mine || a.mine
  })
  const visible = matchStudents(
    inFilter.map((a) => ({ a, firstName: a.studentName, lastName: a.parentName, tcNumber: "" })),
    query
  ).map((x) => x.a)
  const days = [...new Set(visible.map((a) => isoDateTR(a.appointmentAt)))]

  // Seçim sekmeler arasında korunur: iki listenin sınıfları birlikte sunulur
  const grades = [...new Set([...appointments, ...waiting].map((x) => parseStudentGradeLevel(x.grade)))].filter((g) => g != null).sort((a, b) => a - b)
  const visibleWaiting = matchStudents(waiting.filter(inGrade), query)

  const actions = (a: AppointmentDto) => {
    const busy = busyId === a.id
    const undo = !a.nextAt && (
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => void undoResult(a)}>
        <Undo2 className="mr-1 h-4 w-4" /> Geri al
      </Button>
    )
    const editNote = a.status !== "PLANLANDI" && (
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => enterResult(a, a.status as ResultTarget["result"])}>
        <Pencil className="mr-1 h-4 w-4" /> {a.resultNote ? "Notu düzenle" : "Not ekle"}
      </Button>
    )
    if (a.status === "PLANLANDI") {
      return (
        <>
          <Button size="sm" disabled={busy} onClick={() => enterResult(a, "GELDI")}>
            <Check className="mr-1 h-4 w-4" /> Geldi
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => enterResult(a, "GELMEDI")}>
            Gelmedi
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu düzenle`} title="Düzenle" onClick={() => setDialog({ appointment: a })}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu iptal et`} title="İptal et" onClick={() => enterResult(a, "IPTAL")}>
            <X className="h-4 w-4 text-red-600" />
          </Button>
        </>
      )
    }
    // Kaydı yenilenen öğrenci için yapılacak iş kalmaz
    if (a.renewed) return null
    if (a.status === "GELDI") {
      return (
        <>
          <Button size="sm" onClick={() => router.push(`/renewal?studentId=${encodeURIComponent(a.studentId)}`)}>
            Yenilemeye Geç <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
          {editNote}
          {undo}
        </>
      )
    }
    // Sonradan yeni randevu verilmişse eski kayıt yalnızca geçmiştir
    if (appointments.some((x) => x.studentId === a.studentId && x.status === "PLANLANDI")) return null
    return (
      <>
        {a.status === "GELMEDI" && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => enterResult(a, "GELMEDI", true)}>
            <CalendarClock className="mr-1 h-4 w-4" /> Yeni görüşme ayarla
          </Button>
        )}
        {editNote}
        {undo}
      </>
    )
  }

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Kayıt Yenileme Randevuları</h1>
          <p className="text-sm text-gray-600">{period ? `${period} dönemi için okula davet edilen veliler` : "Açık bir kayıt yenileme dönemi yok"}</p>
        </div>
        {period && (
          <Button onClick={() => setDialog({ student: null })}>
            <Plus className="mr-1 h-4 w-4" /> Yeni Randevu
          </Button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      {!period ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-gray-600">Randevu verebilmek için Ayarlar → Akademik Yıllar bölümünden kayıt yenileme dönemini açın.</CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map((c) => (
              <button
                key={c.label}
                type="button"
                aria-pressed={c.active}
                onClick={c.onClick}
                className={cn("rounded-xl border bg-white p-4 text-left transition-colors hover:border-blue-400", c.active ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200")}
              >
                <span className="block text-2xl font-bold tabular-nums text-gray-900">{c.value}</span>
                <span className="text-sm text-gray-600">{c.label}</span>
              </button>
            ))}
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
                <div className="flex rounded-lg bg-gray-100 p-1">
                  {(["appointments", "waiting"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={tab === t}
                      onClick={() => setTab(t)}
                      className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-white text-gray-900 shadow-sm" : "text-gray-600")}
                    >
                      {t === "appointments" ? "Randevular" : "Randevusuz Öğrenciler"}
                    </button>
                  ))}
                </div>
                <select aria-label="Sınıf" className={filterClass} value={grade} onChange={(e) => setGrade(e.target.value)}>
                  <option value="">Tüm sınıflar</option>
                  {grades.map((g) => (
                    <option key={g} value={String(g)}>
                      {g}. Sınıf
                    </option>
                  ))}
                </select>
                {tab === "appointments" && (
                  <>
                    <select aria-label="Tarih aralığı" className={filterClass} value={range} onChange={(e) => setRange(e.target.value as Range)}>
                      <option value="today">Bugün</option>
                      <option value="week">Bu hafta</option>
                      <option value="all">Tüm tarihler</option>
                    </select>
                    <select aria-label="Durum" className={filterClass} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
                      <option value="active">İptaller hariç</option>
                      {APPOINTMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {APPOINTMENT_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Benim verdiklerim
                    </label>
                  </>
                )}
                <div className="w-full sm:ml-auto sm:w-64">
                  <Input type="text" aria-label="Listede ara" placeholder={tab === "appointments" ? "Öğrenci veya veli ara" : "Öğrenci ara"} value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
              </div>

              {tab === "appointments" ? (
                !days.length ? (
                  <div className="p-8 text-center text-sm text-gray-600">
                    <p>{appointments.length ? "Bu seçime uyan randevu yok." : "Henüz randevu verilmedi."}</p>
                    {appointments.length > 0 && range !== "all" && (
                      <Button variant="outline" size="sm" className="mt-3" onClick={() => setRange("all")}>
                        Tüm tarihlerde ara
                      </Button>
                    )}
                  </div>
                ) : (
                  days.map((day) => (
                    <section key={day}>
                      <h2 className="border-b bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-700">
                        {dayTitle(day)}
                        {day === today && <span className="ml-2 font-normal text-blue-700">Bugün</span>}
                      </h2>
                      <ul className="divide-y border-b">
                        {visible
                          .filter((a) => isoDateTR(a.appointmentAt) === day)
                          .map((a) => (
                            <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
                              <span className="w-12 pt-0.5 font-semibold tabular-nums text-gray-900">{timeTR(a.appointmentAt)}</span>
                              <div className="min-w-0 flex-1 basis-60 text-sm">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="font-medium text-gray-900">{a.studentName}</span>
                                  <span className="text-gray-500">{a.grade}</span>
                                  <Badge variant="outline" className={STATUS_STYLE[a.status]}>
                                    {APPOINTMENT_STATUS_LABELS[a.status]}
                                  </Badge>
                                  {a.renewed && <Badge variant="outline" className={STATUS_STYLE.GELDI}>Yeniledi</Badge>}
                                  {a.status === "PLANLANDI" && !a.renewed && new Date(a.appointmentAt).getTime() < now && <span className="text-xs font-medium text-amber-700">Sonuç girilmedi</span>}
                                </div>
                                <p className="mt-0.5 text-gray-600">
                                  {PARENT_RELATION_LABELS[a.parentRelation]}: {a.parentName} · <PhoneLink phone={a.parentPhone} />
                                </p>
                                {a.note && <p className="mt-1 whitespace-pre-line text-gray-700">{a.note}</p>}
                                <ResultLines a={a} />
                                <p className="mt-0.5 text-xs text-gray-500">
                                  {[a.meetWith && `Görüşecek: ${a.meetWith}`, a.createdByName && `Randevuyu veren: ${a.createdByName}`].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1">{actions(a)}</div>
                            </li>
                          ))}
                      </ul>
                    </section>
                  ))
                )
              ) : !visibleWaiting.length ? (
                <p className="p-8 text-center text-sm text-gray-600">{waiting.length ? "Bu seçime uyan öğrenci yok." : "Randevusuz öğrenci kalmadı."}</p>
              ) : (
                <ul className="divide-y">
                  {visibleWaiting.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                      <div className="min-w-0 flex-1 basis-60">
                        <p>
                          <span className="font-medium text-gray-900">
                            {s.firstName} {s.lastName}
                          </span>
                          <span className="ml-2 text-gray-500">{s.grade}</span>
                          {s.last && (
                            <span className="ml-2 text-xs text-gray-600">
                              Son randevu {shortDay(s.last.appointmentAt)}: {APPOINTMENT_STATUS_LABELS[s.last.status]}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 flex flex-wrap gap-x-4 text-gray-600">
                          <span>
                            Anne: {s.motherName || "—"} · <PhoneLink phone={s.motherPhone} />
                          </span>
                          <span>
                            Baba: {s.fatherName || "—"} · <PhoneLink phone={s.fatherPhone} />
                          </span>
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setDialog({ student: s })}>
                        Randevu Ver
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {resultFor && (
        <ResultDialog
          target={resultFor}
          planned={appointments}
          onClose={() => setResultFor(null)}
          onSaved={() => {
            setResultFor(null)
            void load()
          }}
        />
      )}
      {dialog && (
        <AppointmentDialog
          target={dialog}
          waiting={waiting}
          appointments={appointments}
          hosts={hosts}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            void load()
          }}
        />
      )}
    </div>
  )
}
