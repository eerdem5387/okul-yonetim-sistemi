import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { instructorSelect, resolveClubStaffActor } from "@/lib/clubs/access"

export const dynamic = "force-dynamic"

/** Öğretmene atanmış kulüpler */
export async function GET(request: NextRequest) {
  const actor = await resolveClubStaffActor(request)
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 401 })
  }

  const clubs = await prisma.club.findMany({
    where: { instructorId: actor.staffId },
    include: {
      instructor: { select: instructorSelect },
      _count: { select: { selections: true } },
      membershipRequests: {
        where: { status: "PENDING" },
        select: { id: true },
      },
    },
    orderBy: { name: "asc" },
  })

  return NextResponse.json({
    clubs: clubs.map((club) => ({
      id: club.id,
      name: club.name,
      description: club.description,
      capacity: club.capacity,
      gradeLevels: club.gradeLevels,
      instructor: club.instructor,
      memberCount: club._count.selections,
      pendingRequestCount: club.membershipRequests.length,
    })),
  })
}

/**
 * Öğretmenler kulüp üyeliğinde ekleme/çıkarma yapamaz (talep de gönderemez);
 * üyelikleri yalnızca Kulüp Yönetimi yetkisi olanlar değiştirir.
 */
export async function POST(request: NextRequest) {
  const actor = await resolveClubStaffActor(request)
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 401 })
  }
  return NextResponse.json(
    { error: "Kulüp öğrencilerini yalnızca okul yönetimi ekleyip çıkarabilir." },
    { status: 403 }
  )
}
