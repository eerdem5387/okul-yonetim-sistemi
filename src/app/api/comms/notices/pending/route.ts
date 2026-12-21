import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { attachmentsByOwner } from "@/lib/comms/attachments"

export const dynamic = "force-dynamic"

/** Kişinin henüz okumadığı ihtar, talimat ve duyurular (en eskiden yeniye): zorunlu okuma ekranı */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const notices = await prisma.officialNotice.findMany({
    where: { recipientStaffId: actor.staffId, seenAt: null, deletedAt: null },
    select: {
      id: true,
      batchId: true,
      type: true,
      subject: true,
      body: true,
      createdAt: true,
      senderStaff: { select: { firstName: true, lastName: true } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 50,
  })
  const files = await attachmentsByOwner("notice", notices.map((n) => n.batchId))
  const withFiles = notices.map((n) => ({ ...n, attachments: files.get(n.batchId) ?? [] }))
  return NextResponse.json({ notices: withFiles }, { headers: { "Cache-Control": "no-store" } })
}
