import { after } from "next/server"
import { isoDateTR } from "@/lib/dates"
import { notifyStaff } from "@/lib/neredeyiz/notify"
import { timeTR } from "@/lib/renewal-appointments/rules"

const DAY = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", weekday: "long" })
export const zamanMetni = (at: Date): string => `${isoDateTR(at) === isoDateTR() ? "Bugün" : DAY.format(at)} ${timeTR(at)}`

/** Randevu bildirimi: uygulama içi + mobil push; dokununca Randevularım açılır */
export const sendRandevuPush = (staffIds: string[], title: string, message: string, sekme?: string) =>
  notifyStaff({
    staffIds,
    type: "SORUMLULUK",
    title,
    message,
    priority: "HIGH",
    push: { kind: "randevu", href: `/randevularim${sekme ? `?sekme=${sekme}` : ""}` },
  })

/** Başkasının verdiği, değiştirdiği ya da iptal ettiği randevuyu sahibine haber verir (yanıttan sonra gönderilir). */
export function notifyHost(hostId: string | null | undefined, actorId: string, title: string, message: string): void {
  if (!hostId || hostId === actorId) return
  after(() => sendRandevuPush([hostId], title, message))
}
