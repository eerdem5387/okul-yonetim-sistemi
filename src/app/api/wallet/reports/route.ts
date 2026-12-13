import { NextResponse, type NextRequest } from "next/server"
import { jsonError, walletGuard } from "@/lib/wallet/http"
import { walletReport } from "@/lib/wallet/reports"
import { validateRange } from "@/lib/wallet/reports-rules"

export const maxDuration = 60

/** GET /api/wallet/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&bucket=day|month */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet_reports", "view")
  if (!auth.ok) return auth.response
  const sp = new URL(request.url).searchParams
  const range = validateRange(sp.get("from"), sp.get("to"))
  if (typeof range === "string") return jsonError(range, 400)
  const bucket = sp.get("bucket") === "month" ? "month" : "day"
  try {
    const report = await walletReport({ ...range, bucket })
    return NextResponse.json({ ...report, canExport: await auth.staff.can("wallet_reports", "export") })
  } catch (error) {
    console.error("[wallet] rapor", error)
    return jsonError("Rapor hazırlanamadı.", 500)
  }
}
