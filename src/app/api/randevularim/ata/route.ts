import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { notifyHost } from "@/lib/randevularim/notify"
import { HOST_ERROR, getHostAccess, requireRandevuAccess } from "@/lib/randevularim/server"

const MAX = 500

/** Görüşecek kişisi seçilmemiş kayıt yenileme randevularını topluca bir yetkiliye verir. */
export async function POST(request: NextRequest) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  try {
    const body = await request.json().catch(() => null)
    const { canAssign, hosts } = await getHostAccess(auth.value)
    const host = hosts.find((h) => h.id === body?.hostId)
    if (!canAssign || !host) return NextResponse.json({ error: HOST_ERROR }, { status: 403 })
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, MAX) : []
    if (!ids.length) return NextResponse.json({ error: "Randevu seçin" }, { status: 400 })
    // Arada başkasının atadığı randevu değişmez
    const { count } = await prisma.renewalAppointment.updateMany({
      where: { id: { in: ids }, hostId: null, status: "PLANLANDI" },
      data: { hostId: host.id, meetWith: host.name },
    })
    if (count) notifyHost(host.id, auth.value.staffId, "Yeni randevular", `${count} kayıt yenileme randevusu size verildi.`)
    return NextResponse.json({ count })
  } catch (error) {
    console.error("Error assigning renewal appointments:", error)
    return NextResponse.json({ error: "Randevular atanamadı" }, { status: 500 })
  }
}
