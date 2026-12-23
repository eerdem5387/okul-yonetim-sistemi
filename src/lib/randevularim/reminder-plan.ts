import { isoDateTR } from "@/lib/dates"
import { timeTR } from "@/lib/renewal-appointments/rules"
import { RANDEVU_CATEGORY_LABELS, sureMetni, type RandevuCategory } from "./rules"

/**
 * Randevu hatırlatmalarının kuralları (Prisma'sız):
 *  - yaklasan: görüşmeden 30 dk önce sahibine,
 *  - geciken: saatinden 30 dk sonra sonucu hâlâ girilmemişse sahibine,
 *  - ozet: her akşam 18.00'de yarının randevuları ve sonucu girilmemiş görüşmeler.
 * Görüşecek kişisi seçilmemiş randevular yalnızca öğrenci işlerinin akşam özetinde yer alır.
 */
export const YAKLASAN_DK = 30
export const GECIKEN_DK = 30
export const OZET_SAATI = 18
/** Bundan eski gecikmeler için ayrıca bildirim gitmez, akşam özetinde kalır */
const GECIKEN_PENCERE_SAAT = 6

const DK = 60_000

export type HatirlatmaRandevusu = { id: string; hostId: string | null; category: RandevuCategory; studentName: string; at: Date }
export type HatirlatmaTuru = "yaklasan" | "geciken" | "ozet"
export type Hatirlatma = { staffId: string; tur: HatirlatmaTuru; keys: string[]; title: string; message: string; sekme: "bugun" | "yaklasan" | "bekleyen" }

export const gonderimAnahtari = (staffId: string, tur: string, key: string) => `${staffId}|${tur}|${key}`

/** Saat değişirse anahtar da değişir; ertelenen randevu yeniden hatırlatılır */
const itemKey = (r: HatirlatmaRandevusu) => `${r.id}:${r.at.getTime()}`

const kisaListe = (rows: HatirlatmaRandevusu[]) =>
  rows.slice(0, 4).map((r) => `${timeTR(r.at)} ${r.studentName}`).join(", ") + (rows.length > 4 ? ` ve ${rows.length - 4} randevu daha` : "")

/** `rows`: planlı ve sonucu girilmemiş randevular; `gonderilen`: daha önce giden bildirimlerin anahtarları */
export function hatirlatmaPlani(rows: HatirlatmaRandevusu[], sekreterler: string[], gonderilen: ReadonlySet<string>, now: Date): Hatirlatma[] {
  const t = now.getTime()
  const sirali = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime())
  const plan: Hatirlatma[] = []

  const sahipler = [...new Set(sirali.map((r) => r.hostId).filter((x): x is string => !!x))]
  for (const staffId of sahipler) {
    const yeni = (tur: HatirlatmaTuru, uygun: (fark: number) => boolean) =>
      sirali.filter((r) => r.hostId === staffId && uygun((r.at.getTime() - t) / DK) && !gonderilen.has(gonderimAnahtari(staffId, tur, itemKey(r))))

    const yaklasan = yeni("yaklasan", (dk) => dk > 0 && dk <= YAKLASAN_DK)
    if (yaklasan.length) {
      const [ilk] = yaklasan
      plan.push({
        staffId,
        tur: "yaklasan",
        keys: yaklasan.map(itemKey),
        title: yaklasan.length === 1 ? `Görüşmenize ${sureMetni(ilk.at.getTime() - t)} kaldı` : `${yaklasan.length} görüşmeniz yaklaşıyor`,
        message: yaklasan.length === 1 ? `${timeTR(ilk.at)} · ${ilk.studentName} (${RANDEVU_CATEGORY_LABELS[ilk.category]})` : kisaListe(yaklasan),
        sekme: "bugun",
      })
    }

    const geciken = yeni("geciken", (dk) => dk <= -GECIKEN_DK && dk > -GECIKEN_PENCERE_SAAT * 60)
    if (geciken.length) {
      plan.push({
        staffId,
        tur: "geciken",
        keys: geciken.map(itemKey),
        title: geciken.length === 1 ? "Görüşme sonucu girilmedi" : `${geciken.length} görüşmenin sonucu girilmedi`,
        message: `${kisaListe(geciken)}. Geldi ya da gelmedi olarak işaretleyin.`,
        sekme: "bekleyen",
      })
    }
  }

  const bugun = isoDateTR(now)
  if (Number(timeTR(now).slice(0, 2)) === OZET_SAATI) {
    const yarin = isoDateTR(new Date(t + 24 * 60 * DK))
    for (const staffId of new Set([...sahipler, ...sekreterler])) {
      if (gonderilen.has(gonderimAnahtari(staffId, "ozet", bugun))) continue
      const sekreter = sekreterler.includes(staffId)
      const ilgili = sirali.filter((r) => r.hostId === staffId || (sekreter && !r.hostId))
      const yarinki = ilgili.filter((r) => isoDateTR(r.at) === yarin)
      const bekleyen = ilgili.filter((r) => r.at.getTime() <= t)
      if (!yarinki.length && !bekleyen.length) continue
      const atanmamis = yarinki.filter((r) => !r.hostId).length
      plan.push({
        staffId,
        tur: "ozet",
        keys: [bugun],
        title: yarinki.length ? `Yarın ${yarinki.length} randevu var` : `${bekleyen.length} görüşme sonuç bekliyor`,
        message: [
          yarinki.length && `İlki ${kisaListe(yarinki.slice(0, 1))}.`,
          atanmamis && `${atanmamis} randevuda görüşecek kişi seçilmemiş.`,
          bekleyen.length && `${bekleyen.length} görüşmenin sonucu girilmedi.`,
        ]
          .filter(Boolean)
          .join(" "),
        sekme: yarinki.length ? "yaklasan" : "bekleyen",
      })
    }
  }
  return plan
}
