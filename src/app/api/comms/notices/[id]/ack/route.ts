import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

/** Görüldü — dijital iz */
export async function POST(_request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(_request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const { id } = await context.params

  const notice = await prisma.officialNotice.findUnique({ where: { id } })
  if (!notice || notice.deletedAt) return NextResponse.json({ error: "Kayıt bulunamadı" }, { status: 404 })
  if (notice.recipientStaffId !== actor.staffId) {
    return NextResponse.json({ error: "Bu ileti size ait değil" }, { status: 403 })
  }
  if (notice.seenAt) {
    const existing = await prisma.officialNotice.findUnique({
      where: { id },
      include: {
        senderStaff: { select: { id: true, firstName: true, lastName: true } },
        recipientStaff: { select: { id: true, firstName: true, lastName: true } },
      },
    })
    return NextResponse.json({ notice: existing, alreadySeen: true })
  }

  // İlk okuma zamanı esastır: aynı anda iki cihazdan gelen onay saati değiştiremez,
  // bu arada geri çekilen ileti okunmuş sayılmaz
  const res = await prisma.officialNotice.updateMany({
    where: { id, seenAt: null, deletedAt: null },
    data: { seenAt: new Date() },
  })
  const updated = await prisma.officialNotice.findUnique({
    where: { id },
    include: {
      senderStaff: { select: { id: true, firstName: true, lastName: true } },
      recipientStaff: { select: { id: true, firstName: true, lastName: true } },
    },
  })
  if (!updated || updated.deletedAt) return NextResponse.json({ error: "Kayıt bulunamadı" }, { status: 404 })
  return NextResponse.json({ notice: updated, ...(res.count ? {} : { alreadySeen: true }) })
}
