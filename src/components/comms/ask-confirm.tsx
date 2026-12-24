"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"

type Ask = {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: "default" | "success" | "danger"
}

type Pending = Ask & { resolve: (ok: boolean) => void }

let show: ((p: Pending) => void) | null = null
let open = false

/**
 * "Emin misiniz?" sorusu. Yanlışlıkla gönderme/onaylama olmasın diye her kayıt değiştiren düğme bunu bekler.
 * Pencere zaten açıksa (çift tıklama) false döner. Pencereyi NoticeGate içindeki AskConfirmHost çizer.
 */
export function askConfirm(ask: Ask): Promise<boolean> {
  if (open) return Promise.resolve(false)
  if (!show) return Promise.resolve(window.confirm([ask.title, ask.description].filter(Boolean).join("\n\n")))
  open = true
  return new Promise((resolve) => show!({ ...ask, resolve }))
}

export function AskConfirmHost() {
  const [ask, setAsk] = useState<Pending | null>(null)
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const before = useRef<HTMLElement | null>(null)

  useEffect(() => {
    show = (p) => {
      before.current = document.activeElement as HTMLElement | null
      setAsk(p)
    }
    return () => {
      show = null
      open = false
    }
  }, [])

  const finish = (ok: boolean) => {
    if (!ask) return
    open = false
    setAsk(null)
    ask.resolve(ok)
    before.current?.focus?.()
  }

  if (!ask) return null
  const danger = ask.tone === "danger"
  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && finish(false)}
      onKeyDown={(e) => {
        // Alttaki pencerenin kısayolları çalışmasın
        e.stopPropagation()
        if (e.key === "Escape") finish(false)
        // Basılı tutulan Enter soruyu kendiliğinden onaylamasın
        if (e.key === "Enter" && e.repeat) e.preventDefault()
        if (e.key === "Tab") {
          const items = [...(box.current?.querySelectorAll<HTMLElement>("button") ?? [])]
          const i = items.indexOf(document.activeElement as HTMLElement)
          e.preventDefault()
          items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus()
        }
      }}
    >
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={ask.description ? `${id}-d` : undefined}
        className="w-full max-w-md rounded-2xl bg-white p-6 text-left shadow-2xl"
      >
        <h2 id={`${id}-t`} className="text-lg font-semibold text-slate-900">{ask.title}</h2>
        {ask.description ? (
          <p id={`${id}-d`} className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-slate-600">{ask.description}</p>
        ) : null}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" autoFocus={danger} onClick={() => finish(false)}>
            {ask.cancelLabel ?? "Hayır"}
          </Button>
          <Button
            type="button"
            variant={danger ? "destructive" : "default"}
            className={ask.tone === "success" ? "bg-emerald-600 text-white hover:bg-emerald-700" : undefined}
            autoFocus={!danger}
            onClick={() => finish(true)}
          >
            {ask.confirmLabel ?? "Evet"}
          </Button>
        </div>
      </div>
    </div>
  )
}
