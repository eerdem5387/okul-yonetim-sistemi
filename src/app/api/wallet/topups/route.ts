import { NextResponse, type NextRequest } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { istanbulDay } from "@/lib/wallet/day"
import { jsonError, walletGuard } from "@/lib/wallet/http"
import { staffNameMap, topUpDto } from "@/lib/wallet/queries"

/**
 * Yükleme listesi.
 *  ?status=AWAITING_APPROVAL → onay bekleyenler (tarih yok)
 *  ?date=YYYY-AA-GG (varsayılan bugün) &mine=1 → o günün yüklemeleri
 */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "view")
  if (!auth.ok) return auth.response
  const params = request.nextUrl.searchParams
  const status = params.get("status")
  const where: Prisma.TopUpWhereInput = {}

  if (status === "AWAITING_APPROVAL") {
    where.status = "AWAITING_APPROVAL"
  } else {
    const dateText = params.get("date")
    if (dateText && !/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return jsonError("Tarih geçersiz.", 400)
    const day = istanbulDay(dateText ? new Date(`${dateText}T12:00:00+03:00`) : new Date())
    where.createdAt = { gte: day.start, lt: day.end }
    where.channel = { not: "VPOS" }
    if (params.get("mine") === "1") where.staffId = auth.staff.staffId
  }

  const rows = await prisma.topUp.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 1000,
    include: {
      wallet: { select: { studentId: true, student: { select: { firstName: true, lastName: true, tcNumber: true } } } },
    },
  })
  const names = await staffNameMap(rows.flatMap((r) => [r.staffId, r.approvedById, r.voidedById]))
  return NextResponse.json({
    topUps: rows.map((r) => ({
      ...topUpDto(r, names),
      studentId: r.wallet.studentId,
      studentName: `${r.wallet.student.firstName} ${r.wallet.student.lastName}`,
    })),
  })
}
