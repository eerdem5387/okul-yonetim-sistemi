import { Check, X } from "lucide-react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/** Kayıt yenileme sözleşmesi: veli bu dönemin kitabını aldı mı? */
export function BookStatusPicker({
  value,
  onChange,
}: {
  value: boolean | null
  onChange: (received: boolean) => void
}) {
  const option = (received: boolean) => {
    const active = value === received
    const Icon = received ? Check : X
    return (
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => onChange(received)}
        className={cn(
          "flex h-11 items-center justify-center gap-2 rounded-lg border-2 text-sm font-semibold transition-colors",
          !active && "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50",
          active && received && "border-green-600 bg-green-600 text-white",
          active && !received && "border-red-600 bg-red-600 text-white"
        )}
      >
        <Icon className="h-4 w-4" />
        {received ? "Kitap Alındı" : "Kitap Alınmadı"}
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <Label id="kitap-durumu">Kitap Durumu *</Label>
      <div role="radiogroup" aria-labelledby="kitap-durumu" className="grid grid-cols-2 gap-2 sm:max-w-md">
        {option(true)}
        {option(false)}
      </div>
      <p className="text-xs text-gray-500">Öğrenciler listesindeki kitap durumu buna göre güncellenir.</p>
    </div>
  )
}
