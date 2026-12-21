import type { Prisma } from "@prisma/client"

/** Blok, sonra blok içindeki liste sırası (bloksuzlar sonda) */
export const DERSLIK_SIRASI: Prisma.DerslikOrderByWithRelationInput[] = [
  { blok: { siraNo: "asc" } },
  { blok: { ad: "asc" } },
  { siraNo: "asc" },
  { ad: "asc" },
]

export const BLOK_SIRASI: Prisma.DerslikBlokOrderByWithRelationInput[] = [{ siraNo: "asc" }, { ad: "asc" }]

/** Dersliğin görünen adı için gereken alanlar */
export const DERSLIK_ADI = { ad: true, kat: true, blok: { select: { ad: true } } } satisfies Prisma.DerslikSelect

/** "Lise · Derslik 1": iki blokta aynı adlı derslik olabildiği için blokla birlikte */
export const tamAd = (d: { ad: string; blok: { ad: string } | null }) => (d.blok ? `${d.blok.ad} · ${d.ad}` : d.ad)
