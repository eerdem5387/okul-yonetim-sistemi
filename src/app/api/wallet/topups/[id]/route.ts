import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, walletGuard } from "@/lib/wallet/http"
import { staffNameMap, topUpDto } from "@/lib/wallet/queries"

type Params = { params: Promise<{ id: string }> }

/** Makbuz için tek yükleme */
export async function GET(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "view")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const row = await prisma.topUp.findUnique({
    where: { id },
    include: {
      wallet: {
        select: {
          paymentCode: true,
          studentId: true,
          student: { select: { firstName: true, lastName: true, tcNumber: true, grade: true } },
        },
      },
    },
  })
  if (!row) return jsonError("Yükleme bulunamadı.", 404)
  const names = await staffNameMap([row.staffId, row.approvedById, row.voidedById])
  const s = row.wallet.student
  return NextResponse.json({
    topUp: topUpDto(row, names),
    student: {
      id: row.wallet.studentId,
      name: `${s.firstName} ${s.lastName}`,
      tcMasked: s.tcNumber.length === 11 ? `${s.tcNumber.slice(0, 3)}******${s.tcNumber.slice(9)}` : "",
      grade: s.grade,
      paymentCode: row.wallet.paymentCode,
    },
  })
}
