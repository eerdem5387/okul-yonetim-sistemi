"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowRight, CalendarClock, Check, Loader2, Pencil, Plus, Undo2, UserPlus, X } from "lucide-react"
import { ResultDialog, type ResultTarget } from "@/app/renewal/randevular/ResultDialog"
import { PhoneLink, ResultLines, STATUS_STYLE, dayTitle, filterClass } from "@/app/renewal/randevular/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import {
  GORUNUMLER,
  GORUNUM_LABELS,
  RANDEVU_CATEGORIES,
  RANDEVU_CATEGORY_LABELS,
  gorunumde,
  sonucBekliyor,
  sureMetni,
  type Gorunum,
  type RandevuCategory,
  type RandevuDto,
  type RandevularResponse,
} from "@/lib/randevularim/rules"
import { APPOINTMENT_STATUS_LABELS, PARENT_RELATION_LABELS, timeTR } from "@/lib/renewal-appointments/rules"
import { matchStudents } from "@/lib/students/match"
import { cn } from "@/lib/utils"
import { NextAppointment } from "./NextAppointment"
import { RandevuDialog } from "./RandevuDialog"

/** Kişi süzgecinde "görüşecek kişi seçilmemiş" */
const NO_HOST = "none"
const EMPTY: Record<Gorunum, string> = {
  bugun: "Bugün için randevu yok.",
  yaklasan: "Yaklaşan randevu yok.",
  bekleyen: "Sonuç bekleyen görüşme yok, her şey güncel.",
  gecmis: "Tamamlanan görüşme yok.",
}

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

const urlOf = (a: RandevuDto) => (a.category === "KAYIT" ? `/api/renewal-appointments/${a.id}` : `/api/randevularim/${a.id}`)

export default function RandevularimView({ initial }: { initial?: Gorunum }) {
  const router = useRouter()
  const [data, setData] = useState<RandevularResponse | null>(null)
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState("")
  const [dialog, setDialog] = useState<{ editing: RandevuDto | null } | null>(null)
  const [resultFor, setResultFor] = useState<ResultTarget | null>(null)
  const [chosen, setChosen] = useState<Gorunum | undefined>(initial)
  const [category, setCategory] = useState<RandevuCategory | "">("")
  const [hostId, setHostId] = useState("")
  const [assignTo, setAssignTo] = useState("")
  const [query, setQuery] = useState("")
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      setData(await istek<RandevularResponse>("/api/randevularim"))
      setNow(Date.now())
      setError("")
    } catch (e) {
      setError(hataMesaji(e))
    }
  }, [])
  const tick = useCallback(() => setNow(Date.now()), [])
  useEffect(() => {
    void load()
    // Saati gelen randevu kendiliğinden "Sonuç bekleyen"e geçer; sekmeye dönünce liste tazelenir
    const timer = setInterval(tick, 30_000)
    const onVisible = () => document.visibilityState === "visible" && void load()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [load, tick])
  const closeDialog = useCallback(() => setDialog(null), [])

  const enterResult = (a: RandevuDto, result: ResultTarget["result"], followUp = false) => setResultFor({ url: urlOf(a), result, followUp, appointment: a })

  const undoResult = async (a: RandevuDto) => {
    if (a.resultNote && !window.confirm("Randevu yeniden planlandı olacak ve yazılan not silinecek. Devam edilsin mi?")) return
    setBusyId(a.id)
    try {
      await istek(urlOf(a), "PATCH", { status: "PLANLANDI" })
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
  const today = isoDateTR(now)
  const canCreate = hosts.length > 0

  const ofHost = appointments.filter((a) => !hostId || (hostId === NO_HOST ? !a.hostId : a.hostId === hostId))
  const inFilter = matchStudents(
    ofHost.filter((a) => !category || a.category === category).map((a) => ({ a, firstName: a.studentName, lastName: `${a.parentName} ${a.hostName} ${a.grade ?? ""}`, tcNumber: "" })),
    query
  ).map((x) => x.a)
  const count = (g: Gorunum) => inFilter.filter((a) => gorunumde(a, g, now)).length
  // Seçim yapılmadıysa: bugün randevu varsa bugün, yoksa yaklaşanlar
  const view = chosen ?? (appointments.some((a) => gorunumde(a, "bugun", now)) ? "bugun" : "yaklasan")
  const visible = inFilter.filter((a) => gorunumde(a, view, now))
  if (view === "gecmis") visible.reverse()
  const days = [...new Set(visible.map((a) => isoDateTR(a.appointmentAt)))]

  const next = ofHost.find((a) => gorunumde(a, "yaklasan", now))
  const waiting = ofHost.filter((a) => sonucBekliyor(a, now)).length
  const unassigned = appointments.filter((a) => !a.hostId && a.status === "PLANLANDI" && !a.renewal?.renewed)
  const assignable = visible.filter((a) => !a.hostId && a.status === "PLANLANDI")

  // Yetkisi kaldırılmış kişinin eski randevuları da süzülebilsin
  const hostFilter = new Map([...hosts.map((h) => [h.id, h.name] as const), ...appointments.filter((a) => a.hostId).map((a) => [a.hostId, a.hostName] as const)])

  const assign = async () => {
    const host = hosts.find((h) => h.id === assignTo)
    if (!host || !window.confirm(`Listedeki ${assignable.length} randevu ${host.name} adına atansın mı?`)) return
    setBusyId("assign")
    try {
      const { count: done } = await istek<{ count: number }>("/api/randevularim/ata", "POST", { hostId: host.id, ids: assignable.map((a) => a.id) })
      notify(`${done} randevu ${host.name} adına atandı`, "success")
      await load()
    } catch (e) {
      notify(hataMesaji(e), "error")
    } finally {
      setBusyId("")
    }
  }

  const actions = (a: RandevuDto) => {
    const busy = busyId === a.id
    if (a.status === "PLANLANDI") {
      return (
        <>
          <Button size="sm" disabled={busy} onClick={() => enterResult(a, "GELDI")}>
            <Check className="mr-1 h-4 w-4" /> Geldi
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => enterResult(a, "GELMEDI")}>
            Gelmedi
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu düzenle`} title="Düzenle" onClick={() => setDialog({ editing: a })}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`${a.studentName} randevusunu iptal et`} title="İptal et" onClick={() => enterResult(a, "IPTAL")}>
            <X className="h-4 w-4 text-red-600" />
          </Button>
        </>
      )
    }
    const status = a.status
    const step = status === "GELDI" ? nextStep(a) : null
    return (
      <>
        {step && (
          <Button size="sm" onClick={() => router.push(step.href)}>
            {step.label} <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        )}
        {status === "GELMEDI" && !a.nextAt && !a.renewal?.renewed && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => enterResult(a, "GELMEDI", true)}>
            <CalendarClock className="mr-1 h-4 w-4" /> Yeni görüşme ayarla
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => enterResult(a, status)}>
          <Pencil className="mr-1 h-4 w-4" /> {a.resultNote ? "Notu düzenle" : "Not ekle"}
        </Button>
        {!a.nextAt && !a.renewal?.renewed && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void undoResult(a)}>
            <Undo2 className="mr-1 h-4 w-4" /> Geri al
          </Button>
        )}
      </>
    )
  }

  /** "25 dk sonra" / "Sonuç bekliyor · 2 sa geçti" */
  const timing = (a: RandevuDto) => {
    const diff = new Date(a.appointmentAt).getTime() - now
    if (sonucBekliyor(a, now)) return <span className="text-xs font-medium text-amber-700">Sonuç bekliyor · {sureMetni(diff)} geçti</span>
    return gorunumde(a, "yaklasan", now) && <span className="text-xs text-gray-600">{sureMetni(diff)} sonra</span>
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

      {next && <NextAppointment key={next.id} a={next} showHost={canAssign} onDue={tick} />}

      {waiting > 0 && view !== "bekleyen" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="flex items-center gap-2 text-sm text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              <strong>{waiting} görüşmenin</strong> saati geçti ama sonucu girilmedi.
            </span>
          </p>
          <Button size="sm" variant="outline" onClick={() => setChosen("bekleyen")}>
            Sonuçları gir
          </Button>
        </div>
      )}

      {canAssign && unassigned.length > 0 && hostId !== NO_HOST && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3">
          <p className="flex items-center gap-2 text-sm text-gray-800">
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              <strong>{unassigned.length} randevuda</strong> görüşecek kişi seçilmemiş; bu randevular kimseye tek tek hatırlatılmaz.
            </span>
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setHostId(NO_HOST)
              setCategory("")
              setQuery("")
              setChosen("yaklasan")
            }}
          >
            Göster ve ata
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <div className="flex gap-1 overflow-x-auto border-b px-2 pt-2 sm:px-3">
            {GORUNUMLER.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={view === g}
                onClick={() => setChosen(g)}
                className={cn("flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium", view === g ? "border-blue-600 text-blue-700" : "border-transparent text-gray-600 hover:text-gray-900")}
              >
                {GORUNUM_LABELS[g]}
                <span className={cn("rounded-full px-2 py-0.5 text-xs tabular-nums", g === "bekleyen" && count(g) ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-700")}>{count(g)}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:px-4">
            <select aria-label="Görüşme türü" className={filterClass} value={category} onChange={(e) => setCategory(e.target.value as RandevuCategory | "")}>
              <option value="">Tüm görüşme türleri</option>
              {RANDEVU_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {RANDEVU_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            {canAssign && (
              <select aria-label="Kişi" className={filterClass} value={hostId} onChange={(e) => setHostId(e.target.value)}>
                <option value="">Tüm kişiler</option>
                {unassigned.length > 0 && <option value={NO_HOST}>Görüşecek kişi seçilmemiş</option>}
                {[...hostFilter].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            <div className="w-full sm:ml-auto sm:w-64">
              <Input type="text" aria-label="Listede ara" placeholder="Öğrenci, veli ya da sınıf ara" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          {hostId === NO_HOST && assignable.length > 0 && canCreate && (
            <div className="flex flex-wrap items-center gap-2 border-b bg-blue-50 px-4 py-3 text-sm text-gray-900">
              <span>Listedeki {assignable.length} randevuda görüşecek kişi:</span>
              <select aria-label="Görüşecek kişi" className={filterClass} value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                <option value="">Seçin</option>
                {hosts.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} · {h.department}
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={!assignTo || busyId === "assign"} onClick={() => void assign()}>
                Hepsine ata
              </Button>
              <span className="text-gray-600">Aramayla listeyi daraltabilirsiniz (ör. 6. Sınıf).</span>
            </div>
          )}

          {!days.length ? (
            <p className="p-8 text-center text-sm text-gray-600">{ofHost.some((a) => gorunumde(a, view, now)) ? "Bu seçime uyan randevu yok." : EMPTY[view]}</p>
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
                      <li key={a.id} className={cn("flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3", sonucBekliyor(a, now) && "bg-amber-50/50")}>
                        <span className="w-12 pt-0.5 font-semibold tabular-nums text-gray-900">{timeTR(a.appointmentAt)}</span>
                        <div className="min-w-0 flex-1 basis-60 text-sm">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-medium text-gray-900">{a.studentName}</span>
                            {a.grade && <span className="text-gray-500">{a.grade}</span>}
                            <Badge variant="outline" className={CATEGORY_STYLE[a.category]}>
                              {RANDEVU_CATEGORY_LABELS[a.category]}
                            </Badge>
                            {a.status !== "PLANLANDI" && (
                              <Badge variant="outline" className={STATUS_STYLE[a.status]}>
                                {APPOINTMENT_STATUS_LABELS[a.status]}
                              </Badge>
                            )}
                            {a.renewal?.renewed && (
                              <Badge variant="outline" className={STATUS_STYLE.GELDI}>
                                Yeniledi
                              </Badge>
                            )}
                            {timing(a)}
                          </div>
                          <p className="mt-0.5 text-gray-600">
                            {a.renewal ? PARENT_RELATION_LABELS[a.renewal.parentRelation] : "Veli"}: {a.parentName} · <PhoneLink phone={a.parentPhone} />
                          </p>
                          {a.note && <p className="mt-1 whitespace-pre-line text-gray-700">{a.note}</p>}
                          <ResultLines a={a} />
                          <p className="mt-0.5 text-xs text-gray-500">
                            {[canAssign && `Görüşecek: ${a.hostName || "seçilmedi"}`, a.createdByName && `Randevuyu veren: ${a.createdByName}`].filter(Boolean).join(" · ")}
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
