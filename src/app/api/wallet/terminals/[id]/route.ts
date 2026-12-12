import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, walletGuard } from "@/lib/wallet/http"
import { generatePairingCode, PAIRING_CODE_TTL_MS, sha256 } from "@/lib/wallet/pos"

type Params = { params: Promise<{ id: string }> }

/**
 * action:
 *  code       → yeni eşleştirme kodu (bilgisayar değiştiyse; eski bilgisayarın anahtarı geçersiz olur)
 *  unpair     → eşleştirmeyi kaldır (kasa bir sonraki istekte kendini kapatır)
 *  deactivate → kasayı devre dışı bırak; activate → yeniden etkinleştir
 */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "approve")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ action: string }>(request)
  const terminal = await prisma.terminal.findUnique({ where: { id }, select: { id: true } })
  if (!terminal) return jsonError("Kasa bulunamadı.", 404)
  switch (body.action) {
    case "code": {
      const code = generatePairingCode()
      const updated = await prisma.terminal.update({
        where: { id },
        data: {
          deviceKeyHash: null,
          pairingCodeHash: sha256(code),
          pairingExpiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS),
          isActive: true,
        },
      })
      return NextResponse.json({ code, expiresAt: updated.pairingExpiresAt })
    }
    case "unpair":
      await prisma.terminal.update({ where: { id }, data: { deviceKeyHash: null, pairingCodeHash: null, pairingExpiresAt: null } })
      return NextResponse.json({ ok: true })
    case "deactivate":
    case "activate":
      await prisma.terminal.update({ where: { id }, data: { isActive: body.action === "activate" } })
      return NextResponse.json({ ok: true })
    default:
      return jsonError("Geçersiz işlem.", 400)
  }
}
