"use client"

import { useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { ArrowRight, Building2, CreditCard, Landmark, Loader2, Tag, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EARLY_FEE_KEYS, FEE_QUOTE_FIELDS, formatFee, isEarlyRegistration, type FeeQuote, type FeeQuoteKey } from "@/lib/students/fee-quote"
import { cn } from "@/lib/utils"

const STYLES: Record<FeeQuoteKey, { icon: typeof Building2; card: string; badge: string; amount: string }> = {
  feeMeb: { icon: Building2, card: "border-slate-300 bg-slate-50", badge: "bg-slate-600", amount: "text-slate-900" },
  feeTransfer: { icon: Landmark, card: "border-emerald-300 bg-emerald-50", badge: "bg-emerald-600", amount: "text-emerald-800" },
  feeCreditCard: { icon: CreditCard, card: "border-blue-300 bg-blue-50", badge: "bg-blue-600", amount: "text-blue-800" },
}

/**
 * Kayıt yenilemede tabletten veliye gösterilen tam ekran ücret bilgisi.
 * Veli gördüğü için TC, telefon gibi kişisel bilgi ya da okul içi not içermez.
 */
export function FeeQuoteDialog({
  studentName,
  gradeLabel,
  yearLabel,
  fees,
  status,
  alreadyRenewed,
  onRetry,
  onClose,
  onProceed,
}: {
  studentName: string
  gradeLabel?: string
  yearLabel?: string
  fees: FeeQuote | null
  status: "loading" | "ready" | "error"
  /** Bu dönem için sözleşme zaten varsa ilerleme düğmesi yerine bilgi gösterilir */
  alreadyRenewed: boolean
  onRetry: () => void
  onClose: () => void
  onProceed: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const early = isEarlyRegistration()
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    boxRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current()
      if (e.key !== "Tab") return
      const items = [...(boxRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])]
      if (items.length === 0) return
      e.preventDefault()
      const i = items.indexOf(document.activeElement as HTMLElement)
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus()
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = overflow
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ucret-baslik"
      tabIndex={-1}
      className="fixed inset-0 z-[1000] overflow-y-auto bg-white outline-none"
    >
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-5 py-5 sm:px-10 sm:py-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="ucret-baslik" className="break-words text-2xl font-bold text-gray-900 sm:text-4xl">
              {studentName}
            </h2>
            <p className="mt-1 text-base text-gray-600 sm:text-xl">
              {[yearLabel && `${yearLabel} eğitim yılı`, gradeLabel, "Kayıt yenileme ücretleri"].filter(Boolean).join(" · ")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-center gap-4 py-6 sm:gap-5">
          {status === "error" ? (
            <div className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-8 text-center">
              <p className="text-xl font-semibold text-amber-900">Ücretler yüklenemedi</p>
              <Button type="button" variant="outline" className="mt-4" onClick={onRetry}>
                Tekrar dene
              </Button>
            </div>
          ) : (
            FEE_QUOTE_FIELDS.map(({ key, label }) => {
              const style = STYLES[key]
              const Icon = style.icon
              const amount = formatFee(fees?.[key])
              return (
                <div
                  key={key}
                  className={cn(
                    "flex flex-col gap-3 rounded-3xl border-2 px-5 py-5 sm:gap-5 sm:px-8 sm:py-7 lg:flex-row lg:items-center lg:justify-between",
                    style.card
                  )}
                >
                  <div className="flex items-center gap-4">
                    <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white sm:h-14 sm:w-14", style.badge)}>
                      <Icon className="h-6 w-6 sm:h-7 sm:w-7" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold leading-snug text-gray-800 sm:text-2xl">{label}</span>
                      {early && amount && EARLY_FEE_KEYS.includes(key) && (
                        <span className={cn("mt-2 inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-base font-bold text-white sm:text-lg", style.badge)}>
                          <Tag className="h-5 w-5" aria-hidden />
                          Erken Kayıt Ücreti
                        </span>
                      )}
                    </span>
                  </div>
                  {status === "loading" ? (
                    <Loader2 className="h-10 w-10 animate-spin text-gray-400" aria-label="Yükleniyor" />
                  ) : amount ? (
                    <span className={cn("whitespace-nowrap text-[clamp(1.9rem,9vw,4.5rem)] font-extrabold leading-none tabular-nums", style.amount)}>
                      {amount} ₺
                    </span>
                  ) : (
                    <span className="text-2xl font-semibold text-gray-400 sm:text-3xl">Belirlenmedi</span>
                  )}
                </div>
              )
            })
          )}
        </div>

        {alreadyRenewed ? (
          <div className="flex flex-col items-center gap-4">
            <p className="text-center text-lg font-medium text-gray-700">Bu dönem için kayıt yenileme sözleşmesi yapılmış.</p>
            <Button type="button" variant="outline" onClick={onClose} className="h-16 w-full rounded-2xl text-xl font-semibold">
              Kapat
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            onClick={onProceed}
            className="h-16 w-full rounded-2xl bg-blue-600 text-xl font-bold text-white hover:bg-blue-700 sm:h-20 sm:text-2xl"
          >
            Sözleşmeye İlerle
            <ArrowRight className="ml-3 h-7 w-7" />
          </Button>
        )}
      </div>
    </div>,
    document.body
  )
}
