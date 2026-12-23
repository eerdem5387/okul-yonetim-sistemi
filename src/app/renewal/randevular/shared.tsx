import { Phone } from "lucide-react"
import { isoDateTR } from "@/lib/dates"
import { secimSinifi } from "@/lib/derslik/istemci"
import { APPOINTMENT_STATUS_LABELS, timeTR, type AppointmentResult, type AppointmentStatus } from "@/lib/renewal-appointments/rules"

/** Randevu ekranlarının (kayıt yenileme ve Randevularım) ortak görünüm parçaları */

export const STATUS_STYLE: Record<AppointmentStatus, string> = {
  PLANLANDI: "border-blue-200 bg-blue-50 text-blue-800",
  GELDI: "border-green-200 bg-green-50 text-green-800",
  GELMEDI: "border-red-200 bg-red-50 text-red-800",
  IPTAL: "border-gray-200 bg-gray-100 text-gray-600",
}

export const filterClass = `${secimSinifi} !w-auto`

export const dayTitle = (day: string) =>
  new Date(`${day}T12:00:00+03:00`).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric", weekday: "long" })

export function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone?.trim()) return <span className="text-gray-400">Telefon yok</span>
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 whitespace-nowrap text-blue-700 hover:underline">
      <Phone className="h-3 w-3" aria-hidden /> {phone}
    </a>
  )
}

const RESULT_LABEL: Record<AppointmentStatus, string> = { PLANLANDI: "", GELDI: "Görüşme sonucu", GELMEDI: "Gelmeme nedeni", IPTAL: "İptal nedeni" }
const when = (at: string) => `${dayTitle(isoDateTR(at))} ${timeTR(at)}`

/** Randevunun sonucu ve önceki / sonraki görüşmesi */
export function ResultLines({ a }: { a: AppointmentResult & { status: AppointmentStatus } }) {
  return (
    <>
      {a.previous && (
        <p className="mt-1 text-xs text-gray-600">
          Önceki görüşme: {when(a.previous.appointmentAt)}, {APPOINTMENT_STATUS_LABELS[a.previous.status]}
          {a.previous.resultNote && ` (${a.previous.resultNote})`}
        </p>
      )}
      {a.resultNote && (
        <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2">
          <p className="text-xs font-medium text-gray-600">
            {RESULT_LABEL[a.status]}
            {a.resultByName && ` · ${a.resultByName}`}
          </p>
          <p className="whitespace-pre-line text-gray-900">{a.resultNote}</p>
        </div>
      )}
      {a.nextAt && <p className="mt-1 text-xs font-medium text-blue-700">Yeni görüşme: {when(a.nextAt)}</p>}
    </>
  )
}
