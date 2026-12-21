/** Derslik ekranlarının ortak istek yardımcısı */
export class IstekHatasi extends Error {
  constructor(
    message: string,
    public govde: Record<string, unknown> | null
  ) {
    super(message)
  }
}

export async function istek<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new IstekHatasi(j?.error || `İstek başarısız (${r.status})`, j)
  return j as T
}

export const hataMesaji = (e: unknown) => (e instanceof Error ? e.message : "İşlem tamamlanamadı")

/** globals.css `select` stilini ezer */
export const secimSinifi =
  "h-9 rounded-md border border-input bg-background !py-0 !pl-2 !pr-8 text-sm truncate focus:outline-none focus:ring-2 focus:ring-ring"
