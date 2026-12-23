/** Hafta (Pazartesi–Pazar) aritmetiği; tarihler "YYYY-AA-GG", saat dilimsiz (öğlen UTC). Tarayıcıda da çalışır. */
const DAY_MS = 24 * 60 * 60 * 1000
const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`)

export const addIsoDays = (iso: string, n: number) =>
  new Date(toDate(iso).getTime() + n * DAY_MS).toISOString().slice(0, 10)

export const mondayOfIso = (iso: string) => addIsoDays(iso, -((toDate(iso).getUTCDay() + 6) % 7))

/** İki pazartesi arasındaki haftalar (ikisi de dahil) */
export function weeksBetween(firstMonday: string, lastMonday: string): string[] {
  const out: string[] = []
  for (let w = firstMonday; w <= lastMonday; w = addIsoDays(w, 7)) out.push(w)
  return out
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", ...opts }).format(toDate(iso))

export const formatIsoDay = (iso: string) => fmt(iso, { day: "numeric", month: "long" })

/** "14–18 Aralık 2026", "28 Aralık 2026 – 1 Ocak 2027" */
export function formatWeek(monday: string, lastOffset = 4): string {
  const end = addIsoDays(monday, lastOffset)
  const full = fmt(end, { day: "numeric", month: "long", year: "numeric" })
  if (monday.slice(0, 7) === end.slice(0, 7)) return `${Number(monday.slice(8))}–${full}`
  if (monday.slice(0, 4) === end.slice(0, 4)) return `${formatIsoDay(monday)} – ${full}`
  return `${fmt(monday, { day: "numeric", month: "long", year: "numeric" })} – ${full}`
}
