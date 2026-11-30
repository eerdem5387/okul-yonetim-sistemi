import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { deleteCommsFiles } from "@/lib/auth/erase-account"
import { canDeleteComms } from "@/lib/comms/access"

export const dynamic = "force-dynamic"

/** Şikâyeti sonuçlandır: mesajı kaldır veya yerinde bırak */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!canDeleteComms(actor.department)) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })

  const { id } = await context.params
  const body = await request.json().catch(() => null)
  const outcome = body?.outcome
  if (outcome !== "REMOVED" && outcome !== "DISMISSED") {
    return NextResponse.json({ error: "Geçersiz işlem" }, { status: 400 })
  }
  const report = await prisma.commsReport.findUnique({ where: { id } })
  if (!report) return NextResponse.json({ error: "Şikâyet bulunamadı" }, { status: 404 })
  if (report.resolvedAt) return NextResponse.json({ error: "Bu şikâyet zaten sonuçlandırılmış" }, { status: 409 })

  const data = { outcome, resolvedAt: new Date(), resolvedByName: `${actor.firstName} ${actor.lastName}`.trim() }
  if (outcome === "REMOVED") {
    const msg = await prisma.classGroupMessage.findUnique({ where: { id: report.messageId }, select: { attachmentUrl: true } })
    // Aynı mesajın bekleyen diğer şikâyetleri de kapanır
    await prisma.$transaction([
      prisma.classGroupMessage.deleteMany({ where: { id: report.messageId } }),
      prisma.commsReport.updateMany({ where: { messageId: report.messageId, resolvedAt: null }, data }),
    ])
    await deleteCommsFiles([msg?.attachmentUrl ?? null])
  } else {
    await prisma.commsReport.update({ where: { id }, data })
  }
  return NextResponse.json({ ok: true })
}
