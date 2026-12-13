import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { istanbulDay } from "@/lib/wallet/day"
import { dayFromKey } from "@/lib/wallet/cash"
import { jsonError, walletGuard } from "@/lib/wallet/http"
import { toKurus } from "@/lib/wallet/money"
import { vposConfig } from "@/lib/wallet/vpos/config"
import { reconcilePending } from "@/lib/wallet/vpos/service"

/** GET /api/wallet/vpos?day=YYYY-MM-DD — günün kartla yüklemeleri (mutabakat için) */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "approve")
  if (!auth.ok) return auth.response
  const key = new URL(request.url).searchParams.get("day") ?? istanbulDay().key
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return jsonError("Tarih geçersiz.", 400)
  const day = dayFromKey(key)
  const rows = await prisma.topUp.findMany({
    where: { channel: "VPOS", createdAt: { gte: day.start, lt: day.end } },
    orderBy: { createdAt: "asc" },
    include: { wallet: { select: { student: { select: { firstName: true, lastName: true } } } } },
  })
  const config = vposConfig()
  return NextResponse.json({
    day: key,
    configured: !!config,
    env: config?.env ?? null,
    canRefund: !!(config?.apiUser && config?.apiPassword),
    rows: rows.map((t) => ({
      id: t.id,
      orderId: t.vposOrderId ?? "",
      amountKurus: toKurus(t.amount),
      status: t.status,
      studentName: `${t.wallet.student.firstName} ${t.wallet.student.lastName}`,
      createdAt: t.createdAt.toISOString(),
      approvedAt: t.approvedAt?.toISOString() ?? null,
      authCode: t.vposAuthCode,
      receiptNo: t.receiptNo,
      voidReason: t.voidReason,
    })),
  })
}

/** POST /api/wallet/vpos — dönüşü gelmemiş ödemeleri hemen bankaya sorar */
export async function POST(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "approve", { write: true })
  if (!auth.ok) return auth.response
  return NextResponse.json(await reconcilePending())
}
