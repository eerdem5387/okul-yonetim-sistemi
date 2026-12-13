/**
 * Kartlı ödeme raporları (veritabanı). Hesap kuralları reports-rules.ts'te.
 *
 * - Para tablosu (açılış, yükleme, ciro, iade, kapanış) defterin kayıt zamanına göre günlere ayrılır.
 * - Ürün, saat ve satış sayısı raporları kasadaki satış zamanına (soldAt) göre hesaplanır; internetsiz
 *   kasada yapılıp ertesi gün gönderilen satış ciroda gönderildiği güne, ürün raporunda satıldığı güne düşer.
 * Türkiye saati sabit UTC+3 (bkz. day.ts); SQL'de de +3 saat kullanılır.
 */
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { dayFromKey } from "./cash"
import { toKurus } from "./money"
import {
  bucketKeys,
  buildPeriodTable,
  rowBalances,
  totalsOf,
  vatOf,
  type Bucket,
  type EntryType,
  type LedgerGroup,
} from "./reports-rules"

const LOCAL = Prisma.sql`interval '3 hours'`

type Dec = Prisma.Decimal | number | string | null

const k = (v: Dec) => (v === null ? 0 : toKurus(v as Prisma.Decimal))

export async function walletReport(input: { from: string; to: string; bucket: Bucket }) {
  const start = dayFromKey(input.from).start
  const end = dayFromKey(input.to).end

  const [openingRow, groups, salesBySp, hourly, products, vat, topUpsByStaff, current, mismatches, salePoints] =
    await Promise.all([
      prisma.$queryRaw<{ total: Dec }[]>`
        SELECT COALESCE(SUM("amount"), 0) AS total FROM "wallet_entries" WHERE "createdAt" < ${start}`,
      prisma.$queryRaw<{ day: string; type: EntryType; salePointId: string | null; channel: string | null; total: Dec; n: bigint }[]>`
        SELECT to_char("createdAt" + ${LOCAL}, 'YYYY-MM-DD') AS day, "type"::text AS type, "salePointId",
               "channel"::text AS channel, SUM("amount") AS total, COUNT(*) AS n
        FROM "wallet_entries"
        WHERE "createdAt" >= ${start} AND "createdAt" < ${end}
        GROUP BY 1, 2, 3, 4`,
      prisma.$queryRaw<{ salePointId: string; completed: bigint; voided: bigint; gross: Dec; offline: bigint; students: bigint }[]>`
        SELECT "salePointId",
               COUNT(*) FILTER (WHERE "status" = 'COMPLETED') AS completed,
               COUNT(*) FILTER (WHERE "status" = 'VOIDED') AS voided,
               COALESCE(SUM("total") FILTER (WHERE "status" = 'COMPLETED'), 0) AS gross,
               COUNT(*) FILTER (WHERE "offline" AND "status" = 'COMPLETED') AS offline,
               COUNT(DISTINCT "walletId") FILTER (WHERE "status" = 'COMPLETED') AS students
        FROM "wallet_sales"
        WHERE "soldAt" >= ${start} AND "soldAt" < ${end}
        GROUP BY 1`,
      prisma.$queryRaw<{ salePointId: string; hour: number; n: bigint; total: Dec }[]>`
        SELECT "salePointId", EXTRACT(HOUR FROM "soldAt" + ${LOCAL})::int AS hour, COUNT(*) AS n, SUM("total") AS total
        FROM "wallet_sales"
        WHERE "status" = 'COMPLETED' AND "soldAt" >= ${start} AND "soldAt" < ${end}
        GROUP BY 1, 2`,
      prisma.$queryRaw<{ salePointId: string; productId: string | null; name: string; qty: bigint; total: Dec }[]>`
        SELECT s."salePointId", i."productId", MAX(i."nameSnapshot") AS name, SUM(i."quantity") AS qty, SUM(i."lineTotal") AS total
        FROM "wallet_sale_items" i JOIN "wallet_sales" s ON s."id" = i."saleId"
        WHERE s."status" = 'COMPLETED' AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY 1, 2, CASE WHEN i."productId" IS NULL THEN i."nameSnapshot" END`,
      prisma.$queryRaw<{ salePointId: string; rate: Dec; total: Dec }[]>`
        SELECT s."salePointId", i."vatRate" AS rate, SUM(i."lineTotal") AS total
        FROM "wallet_sale_items" i JOIN "wallet_sales" s ON s."id" = i."saleId"
        WHERE s."status" = 'COMPLETED' AND s."soldAt" >= ${start} AND s."soldAt" < ${end}
        GROUP BY 1, 2`,
      prisma.$queryRaw<{ staffId: string | null; channel: string; total: Dec; n: bigint }[]>`
        SELECT t."staffId", e."channel"::text AS channel, SUM(e."amount") AS total,
               COUNT(*) FILTER (WHERE e."type" = 'TOPUP') AS n
        FROM "wallet_entries" e JOIN "wallet_topups" t ON t."id" = e."topUpId"
        WHERE e."type" IN ('TOPUP', 'TOPUP_VOID') AND e."createdAt" >= ${start} AND e."createdAt" < ${end}
        GROUP BY 1, 2`,
      prisma.$queryRaw<{ positive: bigint; negative: bigint; positiveTotal: Dec; negativeTotal: Dec }[]>`
        SELECT COUNT(*) FILTER (WHERE "balance" > 0) AS positive, COUNT(*) FILTER (WHERE "balance" < 0) AS negative,
               COALESCE(SUM("balance") FILTER (WHERE "balance" > 0), 0) AS "positiveTotal",
               COALESCE(SUM("balance") FILTER (WHERE "balance" < 0), 0) AS "negativeTotal"
        FROM "wallets"`,
      prisma.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM (
          SELECT w."id" FROM "wallets" w LEFT JOIN "wallet_entries" e ON e."walletId" = w."id"
          GROUP BY w."id", w."balance" HAVING w."balance" <> COALESCE(SUM(e."amount"), 0)
        ) x`,
      prisma.salePoint.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    ])

  const ledger: LedgerGroup[] = groups.map((g) => ({
    day: g.day,
    type: g.type,
    salePointId: g.salePointId,
    channel: g.channel,
    amountKurus: k(g.total),
    count: Number(g.n),
  }))
  const rows = buildPeriodTable(k(openingRow[0]?.total ?? 0), ledger, bucketKeys(input.from, input.to, input.bucket), input.bucket)
  const unbalanced = rows.filter((r) => !rowBalances(r)).map((r) => r.key)

  const staffIds = [...new Set(topUpsByStaff.map((r) => r.staffId).filter((x): x is string => !!x))]
  const staff = staffIds.length
    ? await prisma.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, firstName: true, lastName: true } })
    : []
  const staffName = new Map(staff.map((s) => [s.id, `${s.firstName} ${s.lastName}`]))

  const byStaff = new Map<string, { staffId: string | null; name: string; count: number; totalKurus: number; byChannel: Record<string, number> }>()
  for (const r of topUpsByStaff) {
    const key = r.staffId ?? (r.channel === "VPOS" ? "vpos" : "none")
    const name = r.staffId ? (staffName.get(r.staffId) ?? "Bilinmeyen personel") : r.channel === "VPOS" ? "Veli (kartla)" : "Sistem"
    if (!byStaff.has(key)) byStaff.set(key, { staffId: r.staffId, name, count: 0, totalKurus: 0, byChannel: {} })
    const s = byStaff.get(key)!
    s.count += Number(r.n)
    s.totalKurus += k(r.total)
    s.byChannel[r.channel] = (s.byChannel[r.channel] ?? 0) + k(r.total)
  }

  const c = current[0]
  return {
    from: input.from,
    to: input.to,
    bucket: input.bucket,
    salePoints,
    rows,
    totals: totalsOf(rows),
    unbalanced,
    sales: salesBySp.map((s) => ({
      salePointId: s.salePointId,
      count: Number(s.completed),
      voidedCount: Number(s.voided),
      offlineCount: Number(s.offline),
      studentCount: Number(s.students),
      grossKurus: k(s.gross),
      averageKurus: Number(s.completed) ? Math.round(k(s.gross) / Number(s.completed)) : 0,
    })),
    hourly: hourly.map((h) => ({ salePointId: h.salePointId, hour: h.hour, count: Number(h.n), totalKurus: k(h.total) })),
    products: products
      .map((p) => ({ salePointId: p.salePointId, productId: p.productId, name: p.name, quantity: Number(p.qty), totalKurus: k(p.total) }))
      .sort((a, b) => b.totalKurus - a.totalKurus),
    vat: vat.map((v) => {
      const rate = Number(v.rate ?? 0)
      const gross = k(v.total)
      const tax = vatOf(gross, rate)
      return { salePointId: v.salePointId, rate, grossKurus: gross, vatKurus: tax, netKurus: gross - tax }
    }),
    topUpsByStaff: [...byStaff.values()].sort((a, b) => b.totalKurus - a.totalKurus),
    current: {
      positiveCount: Number(c?.positive ?? 0),
      negativeCount: Number(c?.negative ?? 0),
      positiveKurus: k(c?.positiveTotal ?? 0),
      negativeKurus: k(c?.negativeTotal ?? 0),
      ledgerMismatchCount: Number(mismatches[0]?.n ?? 0),
    },
  }
}

export type WalletReport = Awaited<ReturnType<typeof walletReport>>
