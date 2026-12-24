import { CreditCard, Landmark } from "lucide-react"
import { Label } from "@/components/ui/label"
import { feeForMethod, PAYMENT_METHODS, type PaymentMethod } from "@/lib/payment-method"
import { formatFee, type FeeQuote } from "@/lib/students/fee-quote"
import { cn } from "@/lib/utils"

const ICONS = { Havale: Landmark, "Kredi Kartı": CreditCard } as const

/** Velinin ödeme şekli: seçilen tutar sözleşmedeki öğrenci ücreti olur */
export function PaymentMethodPicker({
  value,
  fees,
  canEditFees,
  required = true,
  onChange,
}: {
  value: PaymentMethod | null
  fees: Partial<FeeQuote> | null
  /** Kurucu ve sistem yöneticisi, tutarı girilmemiş şekli de seçip tutarı elle yazabilir */
  canEditFees: boolean
  required?: boolean
  onChange: (method: PaymentMethod) => void
}) {
  return (
    <div className="space-y-2">
      <Label id="odeme-sekli" className="text-lg font-semibold">
        Ödeme Şekli{required ? " *" : ""}
      </Label>
      <p className="text-sm text-gray-600">Velinin seçtiği ödeme şeklini işaretleyin. Öğrenci ücreti buna göre gelir.</p>
      <div role="radiogroup" aria-labelledby="odeme-sekli" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {PAYMENT_METHODS.map(({ value: method }) => {
          const Icon = ICONS[method]
          const fee = feeForMethod(fees, method)
          const active = value === method
          return (
            <button
              key={method}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!fee && !canEditFees}
              onClick={() => onChange(method)}
              className={cn(
                "flex items-center gap-4 rounded-xl border-2 p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                active ? "border-blue-600 bg-blue-50" : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50"
              )}
            >
              <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", active ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600")}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-gray-900">{method}</span>
                <span className={cn("block tabular-nums", fee ? "text-xl font-bold text-gray-900" : "text-sm text-gray-500")}>
                  {fee ? `${formatFee(fee)} ₺` : "Ücret girilmemiş"}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
