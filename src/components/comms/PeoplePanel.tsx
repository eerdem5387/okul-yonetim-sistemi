"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckCheck, ChevronLeft, Clock, Loader2, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { notify } from "@/lib/notify"
import { formatRecordTime, NOTICE_TYPE_LABEL } from "@/lib/comms/labels"
import { AttachmentList } from "./Attachments"
import { commsApi, CountBadge, dayKey, dayLabel, deptLabel, EmptyState, fullName, NOTICE_TYPE_BADGE, Pill, shortTime, Spinner } from "./shared"
import type { CommsFile, NoticeType, StaffRef } from "./types"

type Person = StaffRef & { isActive: boolean; total: number; unread: number; lastAt: string | null }
type HistoryNotice = {
  id: string; type: NoticeType; subject: string; body: string; createdAt: string; seenAt: string | null
  remindedAt: string | null; remindCount: number; deletedAt: string | null; senderStaff: StaffRef | null
  attachments?: CommsFile[]
}
type History = { person: StaffRef & { isActive: boolean }; notices: HistoryNotice[]; nextCursor: string | null }

/** Yönetim: kişiyle sohbet görünümü. Hangi iletiyi ne zaman aldı, ne zaman okudu */
export function PeoplePanel({ focusId }: { focusId?: string | null }) {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [selected, setSelected] = useState<string | null>(focusId ?? null)
  const [query, setQuery] = useState("")
  const [onlyUnread, setOnlyUnread] = useState(false)

  const load = useCallback(async () => {
    try {
      setPeople((await commsApi<{ people: Person[] }>("/api/comms/notices/people")).people)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Kişiler yüklenemedi")
      setPeople((p) => p ?? [])
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR")
    return (people ?? []).filter(
      (p) => (!onlyUnread || p.unread > 0) && (!q || `${fullName(p)} ${deptLabel(p.department)}`.toLocaleLowerCase("tr-TR").includes(q))
    )
  }, [people, query, onlyUnread])

  if (!people) return <Spinner />
  const waiting = people.filter((p) => p.unread).length

  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`min-h-0 w-full flex-col border-slate-200 md:flex md:w-80 md:shrink-0 md:border-r ${selected ? "hidden" : "flex"}`}>
        <div className="space-y-2 border-b bg-slate-50 p-3">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ad veya birim ara…" className="h-9 bg-white text-sm" />
          <button type="button" aria-pressed={onlyUnread} onClick={() => setOnlyUnread((v) => !v)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${onlyUnread ? "bg-amber-500 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            Okumadığı ileti olanlar ({waiting})
          </button>
        </div>
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setSelected(p.id)} className={`w-full px-3 py-3 text-left hover:bg-slate-50 ${selected === p.id ? "bg-blue-50" : ""}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900">{fullName(p)}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{p.lastAt ? shortTime(p.lastAt) : ""}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate">{deptLabel(p.department)}{p.isActive ? "" : " · Pasif"} · {p.total ? `${p.total} ileti` : "İleti yok"}</span>
                  <CountBadge count={p.unread} tone="amber" />
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 ? <li><EmptyState title="Kişi bulunamadı" /></li> : null}
        </ul>
      </aside>
      <main className={`min-h-0 min-w-0 flex-1 flex-col ${selected ? "flex" : "hidden md:flex"}`}>
        {selected ? (
          <PersonChat key={selected} staffId={selected} onBack={() => { setSelected(null); void load() }} />
        ) : (
          <EmptyState title="Bir kişi seçin" hint="Kişiye gönderilen her ihtar, talimat ve duyurunun gönderilme ve okunma zamanını görün." />
        )}
      </main>
    </div>
  )
}

function PersonChat({ staffId, onBack }: { staffId: string; onBack: () => void }) {
  const [data, setData] = useState<History | null>(null)
  const [failed, setFailed] = useState(false)
  const [older, setOlder] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const url = `/api/comms/notices/people/${staffId}`

  const load = useCallback(async () => {
    try {
      const j = await commsApi<History>(url)
      setFailed(false)
      setData((d) => {
        if (!d) return j
        const fresh = new Set(j.notices.map((n) => n.id))
        const kept = d.notices.filter((n) => !fresh.has(n.id) && (!j.notices[0] || n.createdAt <= j.notices[0].createdAt))
        return { ...j, notices: [...kept, ...j.notices], nextCursor: kept.length ? d.nextCursor : j.nextCursor }
      })
    } catch {
      setFailed(true)
    }
  }, [url])

  useEffect(() => {
    void load()
    // Okuma bilgisi ekran açıkken kendiliğinden güncellenir
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 20_000)
    return () => clearInterval(t)
  }, [load])

  const newest = data?.notices[data.notices.length - 1]?.id
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [newest])

  const loadOlder = async () => {
    if (!data?.nextCursor) return
    setOlder(true)
    try {
      const j = await commsApi<History>(`${url}?cursor=${data.nextCursor}`)
      setData((d) => (d ? { ...d, notices: [...j.notices, ...d.notices], nextCursor: j.nextCursor } : j))
    } catch (e) {
      notify(e instanceof Error ? e.message : "Eski iletiler yüklenemedi")
    } finally {
      setOlder(false)
    }
  }

  if (!data)
    return failed ? <EmptyState title="Geçmiş yüklenemedi" action={<Button size="sm" onClick={() => void load()}>Yeniden dene</Button>} /> : <Spinner />

  return (
    <>
      <header className="flex items-center gap-2 border-b px-3 py-2.5">
        <button type="button" aria-label="Kişilere dön" className="rounded-full p-1.5 hover:bg-slate-100 md:hidden" onClick={onBack}><ChevronLeft className="h-5 w-5" /></button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{fullName(data.person)}</p>
          <p className="text-xs text-slate-500">{deptLabel(data.person.department)}{data.person.isActive ? "" : " · Pasif"}</p>
        </div>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto bg-[#eef2f7] px-3 py-4 sm:px-6">
        {data.nextCursor ? (
          <div className="flex justify-center pb-3">
            <Button size="sm" variant="outline" disabled={older} onClick={() => void loadOlder()}>
              {older ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Daha eski iletiler
            </Button>
          </div>
        ) : null}
        {data.notices.length === 0 ? <EmptyState title="Bu kişiye henüz ileti gönderilmedi" /> : null}
        {data.notices.map((n, i) => (
          <div key={n.id}>
            {i === 0 || dayKey(data.notices[i - 1].createdAt) !== dayKey(n.createdAt) ? (
              <div className="flex justify-center py-2"><span className="rounded-full bg-white px-3 py-0.5 text-[11px] font-medium text-slate-500">{dayLabel(n.createdAt)}</span></div>
            ) : null}
            <article className={`mb-3 ml-auto max-w-xl rounded-2xl rounded-br-md bg-white p-4 shadow-sm ${n.deletedAt ? "opacity-70" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Pill className={NOTICE_TYPE_BADGE[n.type]}>{NOTICE_TYPE_LABEL[n.type]}</Pill>
                <span className="text-xs text-slate-500">Gönderen: {fullName(n.senderStaff)}</span>
              </div>
              <p className="mt-2 break-words font-semibold text-slate-900">{n.subject}</p>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs font-medium text-blue-700">Metni göster</summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{n.body}</p>
              </details>
              <AttachmentList files={n.attachments} className="mt-3" />
              <dl className="mt-3 space-y-1 border-t pt-2 text-xs">
                <div className="flex justify-between gap-3 text-slate-600"><dt>Gönderildi</dt><dd className="tabular-nums">{formatRecordTime(n.createdAt)}</dd></div>
                {n.remindCount && n.remindedAt ? (
                  <div className="flex justify-between gap-3 text-slate-600"><dt>Son hatırlatma ({n.remindCount} kez)</dt><dd className="tabular-nums">{formatRecordTime(n.remindedAt)}</dd></div>
                ) : null}
                {n.seenAt ? (
                  <div className="flex justify-between gap-3 font-semibold text-emerald-700"><dt className="flex items-center gap-1"><CheckCheck className="h-4 w-4" /> Gördü ve okudu</dt><dd className="tabular-nums">{formatRecordTime(n.seenAt)}</dd></div>
                ) : (
                  <div className="flex items-center gap-1 font-semibold text-amber-700"><Clock className="h-4 w-4" /> {n.deletedAt ? "Okunmadan geri çekildi" : "Henüz okumadı"}</div>
                )}
                {n.deletedAt ? (
                  <div className="flex justify-between gap-3 text-slate-600"><dt className="flex items-center gap-1"><Undo2 className="h-3.5 w-3.5" /> Geri çekildi</dt><dd className="tabular-nums">{formatRecordTime(n.deletedAt)}</dd></div>
                ) : null}
              </dl>
            </article>
          </div>
        ))}
      </div>
    </>
  )
}
