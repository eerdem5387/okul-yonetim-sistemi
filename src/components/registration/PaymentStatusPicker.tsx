import { Check, X } from "lucide-react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/** Sözleşme: velinin eğitim ücretini ödeyip ödemediği (kitap ve forma ödemesi değil) */
export function PaymentStatusPicker({
  received,
  notReceived,
  onChange,
}: {
  received: boolean
  notReceived: boolean
  onChange: (value: { paymentReceived: boolean; paymentNotReceived: boolean }) => void
}) {
  const option = (paid: boolean) => {
    const active = paid ? received : notReceived
    const Icon = paid ? Check : X
    return (
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => onChange({ paymentReceived: paid, paymentNotReceived: !paid })}
        className={cn(
          "flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition-colors",
          !active && "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50",
          active && paid && "border-green-600 bg-green-600 text-white",
          active && !paid && "border-red-600 bg-red-600 text-white"
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {paid ? "Eğitim Ücreti Alındı" : "Eğitim Ücreti Alınmadı"}
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <Label id="egitim-ucreti-durumu" className="text-lg font-semibold">
        Eğitim Ücreti Ödeme Durumu *
      </Label>
      <p className="text-sm text-gray-600">Eğitim ücreti henüz ödenmediyse “Alınmadı” seçin. Kitap ve forma ödemesi buraya dahil değildir.</p>
      <div role="radiogroup" aria-labelledby="egitim-ucreti-durumu" className="grid grid-cols-1 gap-2 sm:max-w-xl sm:grid-cols-2">
        {option(true)}
        {option(false)}
      </div>
    </div>
  )
}
