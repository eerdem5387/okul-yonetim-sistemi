import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { cashSummary, closeCashSession, dayFromKey } from "@/lib/wallet/cash"
import { istanbulDay } from "@/lib/wallet/day"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { parseAmountInput, toKurus } from "@/lib/wallet/money"
import { staffNameMap } from "@/lib/wallet/queries"

/**
 * GET ?date=YYYY-AA-GG → kendi kapanışım; onay yetkisi olan tüm personelin kapanışlarını da görür.
 * POST { counted, note } → bugünün kapanışını yapar (yalnızca kendi nakdi, yalnızca bugün).
 */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "view")
  if (!auth.ok) return auth.response
  const dayKey = request.nextUrl.searchParams.get("date") || istanbulDay(new Date()).key
  try {
    dayFromKey(dayKey)
  } catch {
    return jsonError("Tarih geçersiz.", 400)
  }
  const all = await auth.staff.can("wallet", "approve")
  const [summary, sessions] = await Promise.all([
    cashSummary(dayKey, all ? undefined : auth.staff.staffId),
    prisma.cashSession.findMany({ where: { date: dayKey, ...(all ? {} : { staffId: auth.staff.staffId }) } }),
  ])
  const staffIds = [...new Set([auth.staff.staffId, ...summary.map((s) => s.staffId), ...sessions.map((s) => s.staffId)])]
  const names = await staffNameMap(staffIds)
  const rows = staffIds
    .filter((id) => id === auth.staff.staffId || all)
    .map((id) => {
      const s = summary.find((x) => x.staffId === id)
      const session = sessions.find((x) => x.staffId === id)
      return {
        staffId: id,
        staffName: names.get(id) ?? "",
        isMe: id === auth.staff.staffId,
        cashCount: s?.count ?? 0,
        liveExpectedKurus: s?.expectedKurus ?? 0,
        closedAt: session?.closedAt ?? null,
        expectedKurus: session?.expectedCash ? toKurus(session.expectedCash) : null,
        countedKurus: session?.countedCash ? toKurus(session.countedCash) : null,
        differenceKurus: session?.difference ? toKurus(session.difference) : null,
        note: session?.note ?? null,
      }
    })
  return NextResponse.json({ date: dayKey, today: istanbulDay(new Date()).key, rows, canSeeAll: all })
}

export async function POST(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "create", { write: true })
  if (!auth.ok) return auth.response
  const body = await readJson<{ counted: string | number; note: string }>(request)
  const countedKurus =
    typeof body.counted === "number" ? Math.round(body.counted * 100) : parseAmountInput(String(body.counted ?? ""))
  if (countedKurus === null || !Number.isFinite(countedKurus)) return jsonError("Sayılan tutar geçersiz.", 400)
  try {
    const session = await closeCashSession({
      staffId: auth.staff.staffId,
      dayKey: istanbulDay(new Date()).key,
      countedKurus,
      note: str(body.note),
    })
    return NextResponse.json({ closedAt: session.closedAt })
  } catch (error) {
    return walletErrorResponse(error, "close cash session")
  }
}
