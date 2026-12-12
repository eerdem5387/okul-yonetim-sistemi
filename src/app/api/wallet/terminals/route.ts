import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, str, walletGuard } from "@/lib/wallet/http"
import { generatePairingCode, PAIRING_CODE_TTL_MS, sha256 } from "@/lib/wallet/pos"

/** Kasa bilgisayarları listesi */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "approve")
  if (!auth.ok) return auth.response
  const rows = await prisma.terminal.findMany({
    orderBy: [{ salePoint: { sortOrder: "asc" } }, { createdAt: "asc" }],
    include: { salePoint: { select: { id: true, name: true } } },
  })
  return NextResponse.json({
    terminals: rows.map((t) => ({
      id: t.id,
      name: t.name,
      salePoint: t.salePoint,
      paired: !!t.deviceKeyHash,
      pairedAt: t.pairedAt,
      pairingPending: !!t.pairingCodeHash && !!t.pairingExpiresAt && t.pairingExpiresAt.getTime() > Date.now(),
      pairingExpiresAt: t.pairingExpiresAt,
      lastSeenAt: t.lastSeenAt,
      appVersion: t.appVersion,
      isActive: t.isActive,
    })),
  })
}

/** Yeni kasa bilgisayarı: adı ve alanı verilir, tek kullanımlık eşleştirme kodu döner (yalnızca bir kez gösterilir) */
export async function POST(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "approve")
  if (!auth.ok) return auth.response
  const body = await readJson<{ salePointId: string; name: string }>(request)
  const name = str(body.name, 60)
  const salePointId = str(body.salePointId, 64)
  if (!name || !salePointId) return jsonError("Alan ve bilgisayar adı zorunlu.", 400)
  const sp = await prisma.salePoint.findUnique({ where: { id: salePointId }, select: { id: true } })
  if (!sp) return jsonError("Satış alanı bulunamadı.", 404)
  const code = generatePairingCode()
  const terminal = await prisma.terminal.create({
    data: { salePointId, name, pairingCodeHash: sha256(code), pairingExpiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS) },
  })
  return NextResponse.json({ id: terminal.id, code, expiresAt: terminal.pairingExpiresAt })
}
