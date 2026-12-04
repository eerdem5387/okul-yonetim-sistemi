// Not: Yol adındaki "ib-dashboard" tarihseldir — bu, genel Faaliyet Yönetimi API'sidir. Yayındaki mobil
// uygulama bu yolu kullandığı için yeniden adlandırılmadı.
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkActivityAccess } from "@/lib/access-control"
import { ActivityMainType, ActivityVerificationStatus, Prisma } from "@prisma/client"
import { MAIN_TYPE_LABELS, getSubtypeConfig } from "@/lib/activity-types-config"
import { resolveActivityYearScope } from "@/lib/activity-academic-year"

export interface UnifiedFaaliyetListItem {
  source: "event"
  id: string
  title: string
  sortDate: string
  participantCount: number
  verificationStatus: ActivityVerificationStatus
  detailHref: string
  teacherOrOrganizer: string | null
  typeLabel: string
  categoryLabel: string | null
  /** Ana tür kodu (EGITIM, SPOR…) */
  mainType: ActivityMainType
  /** Alt türün okunur adı (örn. "Dil Eğitimi") */
  subtypeLabel: string | null
  startDate: string
  endDate: string
}

function aggregateStatuses(statuses: ActivityVerificationStatus[]): ActivityVerificationStatus {
  if (statuses.length === 0) return ActivityVerificationStatus.IMZA_SURECINDE
  if (statuses.some((s) => s === ActivityVerificationStatus.ONAY_BEKLIYOR)) {
    return ActivityVerificationStatus.ONAY_BEKLIYOR
  }
  if (statuses.every((s) => s === ActivityVerificationStatus.ONAYLANDI)) {
    return ActivityVerificationStatus.ONAYLANDI
  }
  return ActivityVerificationStatus.IMZA_SURECINDE
}

export async function GET(request: NextRequest) {
  const { hasAccess } = await checkActivityAccess(request)
  if (!hasAccess) {
    return NextResponse.json({ error: "Bu işlem için yetkiniz bulunmamaktadır" }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1)
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20))
    const studentId = searchParams.get("studentId") || ""
    const search = searchParams.get("search") || ""
    const startDate = searchParams.get("startDate") || ""
    const endDate = searchParams.get("endDate") || ""
    const verificationStatus = searchParams.get("verificationStatus") || ""
    const mainType = searchParams.get("mainType") || ""

    const andE: Prisma.ActivityEventWhereInput[] = []

    // Akademik yıl: varsayılan aktif yıl; ?academicYearId=<id> arşiv, =all tüm yıllar
    const yearScope = await resolveActivityYearScope(searchParams)
    if (Object.keys(yearScope.eventWhere).length > 0) andE.push(yearScope.eventWhere)

    if (mainType && mainType !== "ALL") {
      andE.push({ mainType: mainType as ActivityMainType })
    }
    if (search) {
      andE.push({
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { organizerName: { contains: search, mode: "insensitive" } },
        ],
      })
    }
    if (startDate) {
      andE.push({ startDate: { gte: new Date(startDate) } })
    }
    if (endDate) {
      andE.push({ endDate: { lte: new Date(endDate) } })
    }
    if (studentId) {
      andE.push({ participants: { some: { studentId } } })
    }

    const where = andE.length ? { AND: andE } : undefined

    // 1) Hafif sorgu: tüm eşleşen faaliyetlerin yalnızca id, tarih ve katılımcı durumları.
    //    Durum filtresi katılımcılardan türetildiği için DB'de sayfalanamaz; eskiden 800 kayıtla
    //    kesildiğinden "Tüm yıllar" görünümünde eski faaliyetler listede hiç görünmüyordu.
    const light = await prisma.activityEvent.findMany({
      where,
      select: {
        id: true,
        createdAt: true,
        participants: { select: { verificationStatus: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    })

    let rows = light.map((e) => ({
      id: e.id,
      createdAt: e.createdAt,
      participantCount: e.participants.length,
      verificationStatus: aggregateStatuses(e.participants.map((p) => p.verificationStatus)),
    }))

    if (
      verificationStatus === "IMZA_SURECINDE" ||
      verificationStatus === "ONAY_BEKLIYOR" ||
      verificationStatus === "ONAYLANDI"
    ) {
      const v = verificationStatus as ActivityVerificationStatus
      rows = rows.filter((r) => r.verificationStatus === v)
    }

    const total = rows.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const pageRows = rows.slice((page - 1) * limit, page * limit)

    // 2) Yalnızca bu sayfadaki faaliyetlerin ayrıntıları
    const details = await prisma.activityEvent.findMany({
      where: { id: { in: pageRows.map((r) => r.id) } },
      select: {
        id: true,
        title: true,
        mainType: true,
        subtype: true,
        startDate: true,
        endDate: true,
        teacher: { select: { firstName: true, lastName: true } },
      },
    })
    const detailMap = new Map(details.map((d) => [d.id, d]))

    const slice: UnifiedFaaliyetListItem[] = pageRows.flatMap((r) => {
      const e = detailMap.get(r.id)
      if (!e) return []
      return [
        {
          source: "event" as const,
          id: e.id,
          title: e.title,
          // Liste sıralaması için "oluşturulma tarihi" (createdAt) kullanılır.
          sortDate: r.createdAt.toISOString(),
          participantCount: r.participantCount,
          verificationStatus: r.verificationStatus,
          detailHref: `/faaliyet-yonetimi/${e.id}`,
          teacherOrOrganizer: `${e.teacher.firstName} ${e.teacher.lastName}`,
          typeLabel: MAIN_TYPE_LABELS[e.mainType] ?? e.mainType,
          categoryLabel: e.subtype ?? null,
          mainType: e.mainType,
          subtypeLabel: e.subtype ? getSubtypeConfig(e.mainType, e.subtype)?.label ?? null : null,
          startDate: e.startDate.toISOString(),
          endDate: e.endDate.toISOString(),
        },
      ]
    })

    return NextResponse.json({
      items: slice,
      academicYear: yearScope.academicYear,
      academicYearScope: yearScope.mode,
      pagination: { page, limit, total, totalPages },
    })
  } catch (error) {
    console.error("GET /api/ib-dashboard/faaliyet-list error:", error)
    return NextResponse.json({ error: "Liste alınamadı" }, { status: 500 })
  }
}
