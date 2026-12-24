"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatCommsDate, NOTICE_TYPE_LABEL } from "@/lib/comms/labels"
import { notifyCommsUnreadChanged } from "./unread-events"
import { getAuthHeaders } from "./auth"
import { fullName, NOTICE_TYPE_BADGE, Pill } from "./shared"
import { AskConfirmHost, askConfirm } from "./ask-confirm"
import { AttachmentList } from "./Attachments"
import type { CommsFile, NoticeType } from "./types"

type PendingNotice = {
  id: string
  type: NoticeType
  subject: string
  body: string
  createdAt: string
  senderStaff: { firstName: string; lastName: string } | null
  attachments?: CommsFile[]
}

const EXCLUDED = ["/login", "/veli-login", "/veli", "/kulup-secimi", "/ib-viewer", "/change-password"]
/** Açılış kontrolü yanıt vermezse sayfa kilitli kalmasın */
const FIRST_CHECK_MS = 5000
let checkedToken: string | null = null

function staffToken(pathname: string | null): string | null {
  if (!pathname || EXCLUDED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null
  const role = localStorage.getItem("auth_role")
  if (!role || role === "parent" || !localStorage.getItem("staff_id")) return null
  return localStorage.getItem("auth_token")
}

/**
 * Personele gönderilen ihtar / talimat / duyuru okunup "Devam Et" denmeden panel kullanılamaz.
 * Ekran sayfanın üstüne gelir; alttaki yarım kalmış form kaybolmaz.
 */
export function NoticeGate({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [queue, setQueue] = useState<PendingNotice[]>([])
  const [done, setDone] = useState(0)
  const [checking, setChecking] = useState(false)
  const requestNo = useRef(0)

  const check = useCallback(async () => {
    const token = staffToken(pathname)
    const no = ++requestNo.current
    if (!token) {
      setQueue([])
      setChecking(false)
      return
    }
    const first = checkedToken !== token
    if (first) setChecking(true)
    const timer = first ? setTimeout(() => no === requestNo.current && setChecking(false), FIRST_CHECK_MS) : undefined
    try {
      const res = await fetch("/api/comms/notices/pending", { headers: getAuthHeaders(), cache: "no-store" })
      if (!res.ok || no !== requestNo.current) return
      const json = (await res.json()) as { notices: PendingNotice[] }
      if (no !== requestNo.current) return
      checkedToken = token
      setQueue(json.notices)
      if (!json.notices.length) setDone(0)
    } catch {
      // Ağ hatası paneli kilitlemez; sonraki geçişte yeniden denenir
    } finally {
      clearTimeout(timer)
      if (no === requestNo.current) setChecking(false)
    }
  }, [pathname])

  useEffect(() => {
    void check()
    const onVisible = () => document.visibilityState === "visible" && void check()
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [check])

  const current = queue[0]
  const blocked = Boolean(current) || checking

  return (
    <>
      <AskConfirmHost />
      <div style={{ display: "contents" }} inert={blocked}>
        {children}
      </div>
      {current ? (
        <NoticeScreen
          key={current.id}
          notice={current}
          position={done + 1}
          total={done + queue.length}
          onDone={() => {
            // Uçuştaki eski kontrol, okunan iletiyi geri getirmesin
            requestNo.current++
            setQueue((q) => q.filter((n) => n.id !== current.id))
            setDone((d) => (queue.length > 1 ? d + 1 : 0))
            notifyCommsUnreadChanged()
            if (queue.length === 1) void check()
          }}
        />
      ) : checking ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-white" role="status" aria-label="Yükleniyor">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : null}
    </>
  )
}

function NoticeScreen({ notice, position, total, onDone }: {
  notice: PendingNotice
  position: number
  total: number
  onDone: () => void
}) {
  const [read, setRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)

  const measure = useCallback(() => {
    const el = scroller.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 24) setRead(true)
  }, [])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    scroller.current?.focus()
    const ro = new ResizeObserver(measure)
    if (scroller.current) ro.observe(scroller.current)
    if (content.current) ro.observe(content.current)
    // Boyut olayı gecikirse kısa iletide buton kilitli kalmasın
    const timer = setTimeout(measure, 100)
    return () => {
      clearTimeout(timer)
      ro.disconnect()
      document.body.style.overflow = prev
    }
  }, [measure])

  const proceed = async () => {
    if (busy) return
    if (!(await askConfirm({ title: "Okudum olarak kaydedilsin mi?", description: "İletiyi okuduğunuz tarih ve saatiyle resmi kayda geçer. Emin misiniz?" }))) return
    setBusy(true)
    setError("")
    try {
      const res = await fetch(`/api/comms/notices/${notice.id}/ack`, { method: "POST", headers: getAuthHeaders() })
      // 404: bu arada geri çekilmiş ileti
      if (!res.ok && res.status !== 404) throw new Error()
      onDone()
    } catch {
      setError("Kaydedilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin.")
      setBusy(false)
    }
  }

  const logout = () => {
    for (const k of ["auth_role", "auth_token", "staff_id", "staff_name", "staff_department"]) localStorage.removeItem(k)
    window.location.href = "/login"
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="notice-gate-title" className="fixed inset-0 z-[1000] flex h-[100dvh] flex-col bg-slate-100">
      <header className="border-b bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Okumanız gereken ileti{total > 1 ? ` · ${position} / ${total}` : ""}</p>
          <button type="button" onClick={logout} className="text-sm text-slate-500 hover:underline">Çıkış yap</button>
        </div>
      </header>
      <div ref={scroller} tabIndex={0} onScroll={measure} className="min-h-0 flex-1 overflow-y-auto focus:outline-none">
        <div ref={content} className="mx-auto max-w-3xl px-4 py-6">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <Pill className={NOTICE_TYPE_BADGE[notice.type]}>{NOTICE_TYPE_LABEL[notice.type]}</Pill>
            <h1 id="notice-gate-title" className="mt-3 break-words text-2xl font-bold text-slate-900">{notice.subject}</h1>
            <p className="mt-1 text-sm text-slate-500">{fullName(notice.senderStaff)} · {formatCommsDate(notice.createdAt)}</p>
            <div className="mt-6 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{notice.body}</div>
            <AttachmentList files={notice.attachments} className="mt-6 border-t border-slate-200 pt-4" />
          </article>
        </div>
      </div>
      <footer className="border-t bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-3xl space-y-2">
          {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
          <p className="text-xs text-slate-600">
            {read
              ? "“Devam et”e basarak bu mesajı gördüğümü ve okuduğumu onaylıyorum. Tarih ve saat kaydedilir."
              : "Devam etmek için iletiyi sonuna kadar okuyun."}
          </p>
          <Button className="w-full" disabled={!read || busy} onClick={() => void proceed()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Devam Et
          </Button>
        </div>
      </footer>
    </div>
  )
}
