import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, str } from "@/lib/wallet/http"
import { generateDeviceKey, normalizePairingCode, sha256 } from "@/lib/wallet/pos"

/**
 * Bilgisayarı kasa olarak eşleştirir. Panelde üretilen tek kullanımlık kod girilir; karşılığında
 * bilgisayara cihaz anahtarı verilir (sunucuda yalnızca özeti tutulur). Kod bir kez kullanılır.
 */
export async function POST(request: NextRequest) {
  const body = await readJson<{ code: string; appVersion: string }>(request)
  const code = normalizePairingCode(str(body.code, 20) ?? "")
  if (code.length !== 9) return jsonError("Eşleştirme kodu 8 karakter olmalı.", 400)
  const codeHash = sha256(code)
  const terminal = await prisma.terminal.findFirst({
    where: { pairingCodeHash: codeHash, isActive: true },
    include: { salePoint: { select: { id: true, code: true, name: true } } },
  })
  if (!terminal || !terminal.pairingExpiresAt || terminal.pairingExpiresAt.getTime() < Date.now()) {
    return jsonError("Kod geçersiz veya süresi dolmuş. Panelden yeni kod alın.", 400)
  }
  const deviceKey = generateDeviceKey()
  // Kodu aynı anda iki bilgisayar kullanamasın: yalnızca kod hâlâ aynıysa güncelle
  const updated = await prisma.terminal.updateMany({
    where: { id: terminal.id, pairingCodeHash: codeHash },
    data: {
      deviceKeyHash: sha256(deviceKey),
      pairingCodeHash: null,
      pairingExpiresAt: null,
      pairedAt: new Date(),
      lastSeenAt: new Date(),
      appVersion: str(body.appVersion, 40),
    },
  })
  if (updated.count !== 1) return jsonError("Kod az önce kullanıldı. Panelden yeni kod alın.", 409)
  return NextResponse.json({
    terminalId: terminal.id,
    terminalName: terminal.name,
    salePoint: terminal.salePoint,
    deviceKey,
  })
}
