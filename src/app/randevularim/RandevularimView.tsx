"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, CalendarClock, Check, Loader2, Pencil, Plus, Undo2, X } from "lucide-react"
import { PhoneLink, STATUS_STYLE, dayTitle, filterClass } from "@/app/renewal/randevular/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import { RANDEVU_CATEGORIES, RANDEVU_CATEGORY_LABELS, type RandevuCategory, type RandevuDto, type RandevularResponse } from "@/lib/randevularim/rules"
import { APPOINTMENT_STATUSES, APPOINTMENT_STATUS_LABELS, PARENT_RELATION_LABELS, timeTR, weekRange, type AppointmentStatus } from "@/lib/renewal-appointments/rules"
import { matchStudents } from "@/lib/students/match"
import { cn } from "@/lib/utils"
import { RandevuDialog } from "./RandevuDialog"

/** "open" = bugün ve sonrası + sonucu girilmemiş geçmiş randevular */
type Range = "open" | "today" | "week" | "all"
type StatusFilter = AppointmentStatus | "active"

const CATEGORY_STYLE: Record<RandevuCategory, string> = {
  ADAY: "border-violet-200 bg-violet-50 text-violet-800",
  TEKLIF: "border-amber-200 bg-amber-50 text-amber-800",
  VELI: "border-teal-200 bg-teal-50 text-teal-800",
  KAYIT: "border-sky-200 bg-sky-50 text-sky-800",
}

/** Gelen veliyle yapılacak işin ekranı */
const nextStep = (a: RandevuDto): { href: string; label: string } | null =>
  a.category === "ADAY"
    ? { href: "/aday-ogrenci-tespiti", label: "Aday kaydına geç" }
    : a.category === "TEKLIF"
      ? { href: "/teklif-gorusmeleri", label: "Teklif kaydına geç" }
      : a.renewal && !a.renewal.renewed
        ? { href: `/renewal?studentId=${encodeURIComponent(a.renewal.studentId)}`, label: "Yenilemeye geç" }
        : null

export default function RandevularimView() {
  const router = useRouter()
  const [data, setData] = useState<RandevularResponse | null>(null)
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState("")
  const [dialog, setDialog] = useState<{ editing: RandevuDto | null } | null>(null)
  const [category, setCategory] = useState<RandevuCategory | "">("")
  const [range, setRange] = useState<Range>("open")
  const [status, setStatus] = useState<StatusFilter>("active")
  const [hostId, setHostId] = useState("")
  const [query, setQuery] = useState("")

  const load = useCallback(async () => {
    try {
      setData(await istek<RandevularResponse>("/api/randevularim"))
      setError("")
    } catch (e) {
      setError(hataMesaji(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  const closeDialog = useCallback(() => setDialog(null), [])

  const changeStatus = async (a: RandevuDto, next: AppointmentStatus) => {
    if (next === "IPTAL" && !window.confirm(`${a.studentName} için verilen randevu iptal edilsin mi?`)) return
    setBusyId(a.id)
    try {
      await istek(a.category === "KAYIT" ? `/api/renewal-appointments/${a.id}` : `/api/randevularim/${a.id}`, "PATCH", { status: next })
      await load()
    } catch (e) {
      notify(hataMesaji(e), "error")
    } finally {
      setBusyId("")
    }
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

  const { appointments, hosts, canAssign } = data
  const now = Date.now()
  const today = isoDateTR()
  const week = weekRange(today)
  const canCreate = hosts.length > 0

  // Kartlar da seçilen kişi, tarih ve duruma göre sayar; listeyle hep aynı sayıyı gösterir
  const inFilter = appointments.filter((a) => {
    const day = isoDateTR(a.appointmentAt)
    if (hostId && a.hostId !== hostId) return false
    if (range === "open" && day < today && a.status !== "PLANLANDI") return false
    if (range === "today" && day !== today) return false
    if (range === "week" && (day < week.from || day > week.to)) return false
    return status === "active" ? a.status !== "IPTAL" : a.status === status
  })
  const visible = matchStudents(
    inFilter.filter((a) => !category || a.category === category).map((a) => ({ a, firstName: a.studentName, lastName: `${a.parentName} ${a.hostName}`, tcNumber: "" })),
    query
  ).map((x) => x.a)
  const days = [...new Set(visible.map((a) => isoDateTR(a.appointmentAt)))]

  // Yetkisi kaldırılmış kişinin eski randevuları da süzülebilsin
  const hostFilter = new Map([...hosts.map((h) => [h.id, h.name] as const), ...appointments.map((a) => [a.hostId, a.hostName] as const)])

  const actions = (a: RandevuDto) => {
    const busy = busyId === a.id
    if (a.status === "PLANLANDI") {
      return (
        <>
          <Button size="sm" disabled={busy} onClick={() => void changeStatus(a, "GELDI")}>
            <Check className="mr-1 h-4 w-4" /> Geldi
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void changeStatus(a, "GELMEDI")}>
            Gelmedi
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu düzenle`} title="Düzenle" onClick={() => setDialog({ editing: a })}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu iptal et`} title="İptal et" onClick={() => void changeStatus(a, "IPTAL")}>
            <X className="h-4 w-4 text-red-600" />
          </Button>
        </>
      )
    }
    // Kaydı yenilenen öğrenci için yapılacak iş kalmaz
    if (a.renewal?.renewed) return null
    const step = a.status === "GELDI" ? nextStep(a) : null
    return (
      <>
        {step && (
          <Button size="sm" onClick={() => router.push(step.href)}>
            {step.label} <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        )}
        {a.status === "GELMEDI" && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog({ editing: a })}>
            <CalendarClock className="mr-1 h-4 w-4" /> Ertele
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void changeStatus(a, "PLANLANDI")}>
          <Undo2 className="mr-1 h-4 w-4" /> Geri al
        </Button>
      </>
    )
  }

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Randevularım</h1>
          <p className="text-sm text-gray-600">{canAssign ? "Yetkili kişilerin tüm randevuları. Onların adına randevu oluşturabilirsiniz." : "Size verilen ve kendi oluşturduğunuz randevular"}</p>
        </div>
        {canCreate && (
          <Button onClick={() => setDialog({ editing: null })}>
            <Plus className="mr-1 h-4 w-4" /> Yeni Randevu
          </Button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {canAssign && !canCreate && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Henüz adına randevu verilebilecek kimse yok. Ayarlar → Yetkilendirme bölümünden kurucu, müdür ve rehberlere “Randevularım” yetkisi verin.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(["", ...RANDEVU_CATEGORIES] as const).map((c) => (
          <button
            key={c || "all"}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
            className={cn("rounded-xl border bg-white p-4 text-left transition-colors hover:border-blue-400", category === c ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200")}
          >
            <span className="block text-2xl font-bold tabular-nums text-gray-900">{inFilter.filter((a) => !c || a.category === c).length}</span>
            <span className="text-sm text-gray-600">{c ? RANDEVU_CATEGORY_LABELS[c] : "Tüm randevular"}</span>
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
            {canAssign && (
              <select aria-label="Kişi" className={filterClass} value={hostId} onChange={(e) => setHostId(e.target.value)}>
                <option value="">Tüm kişiler</option>
                {[...hostFilter].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            <select aria-label="Tarih aralığı" className={filterClass} value={range} onChange={(e) => setRange(e.target.value as Range)}>
              <option value="open">Yaklaşan ve sonuç bekleyen</option>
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
            <div className="w-full sm:ml-auto sm:w-64">
              <Input type="text" aria-label="Listede ara" placeholder="Öğrenci veya veli ara" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          {!days.length ? (
            <p className="p-8 text-center text-sm text-gray-600">{appointments.length ? "Bu seçime uyan randevu yok." : "Henüz randevu yok."}</p>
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
                            {a.grade && <span className="text-gray-500">{a.grade}</span>}
                            <Badge variant="outline" className={CATEGORY_STYLE[a.category]}>
                              {RANDEVU_CATEGORY_LABELS[a.category]}
                            </Badge>
                            <Badge variant="outline" className={STATUS_STYLE[a.status]}>
                              {APPOINTMENT_STATUS_LABELS[a.status]}
                            </Badge>
                            {a.renewal?.renewed && (
                              <Badge variant="outline" className={STATUS_STYLE.GELDI}>
                                Yeniledi
                              </Badge>
                            )}
                            {a.status === "PLANLANDI" && !a.renewal?.renewed && new Date(a.appointmentAt).getTime() < now && (
                              <span className="text-xs font-medium text-amber-700">Sonuç girilmedi</span>
                            )}
                          </div>
                          <p className="mt-0.5 text-gray-600">
                            {a.renewal ? PARENT_RELATION_LABELS[a.renewal.parentRelation] : "Veli"}: {a.parentName} · <PhoneLink phone={a.parentPhone} />
                          </p>
                          {a.note && <p className="mt-1 whitespace-pre-line text-gray-700">{a.note}</p>}
                          <p className="mt-0.5 text-xs text-gray-500">
                            {[canAssign && `Görüşecek: ${a.hostName}`, a.createdByName && `Randevuyu veren: ${a.createdByName}`].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">{actions(a)}</div>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </CardContent>
      </Card>

      {dialog && (
        <RandevuDialog
          editing={dialog.editing}
          data={data}
          initialCategory={category || "ADAY"}
          initialHostId={hosts.some((h) => h.id === hostId) ? hostId : ""}
          onClose={closeDialog}
          onSaved={() => {
            setDialog(null)
            void load()
          }}
        />
      )}
    </div>
  )
}
