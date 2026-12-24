import { requireStaff } from "@/lib/auth/api-guard"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

// GET - Tüm görüşmeleri listele (filtreleme ile)
export async function GET(request: NextRequest) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const searchParams = request.nextUrl.searchParams
    const studentId = searchParams.get("studentId")
    const startDate = searchParams.get("startDate")
    const endDate = searchParams.get("endDate")
    const counselorName = searchParams.get("counselorName")
    const page = parseInt(searchParams.get("page") || "1")
    const limit = parseInt(searchParams.get("limit") || "50")

    const whereConditions: Record<string, unknown> = {}

    if (studentId) {
      whereConditions.studentId = studentId
    }

    if (counselorName) {
      whereConditions.counselorName = counselorName
    }

    if (startDate || endDate) {
      whereConditions.meetingDate = {}
      if (startDate) {
        whereConditions.meetingDate = {
          ...whereConditions.meetingDate as Record<string, unknown>,
          gte: new Date(startDate)
        }
      }
      if (endDate) {
        whereConditions.meetingDate = {
          ...whereConditions.meetingDate as Record<string, unknown>,
          // Yalnız gün gelirse o günün tamamı dahil
          lte: new Date(/^\d{4}-\d{2}-\d{2}$/.test(endDate) ? `${endDate}T23:59:59.999Z` : endDate)
        }
      }
    }

    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 50
    const safePage = Number.isFinite(page) && page > 0 ? page : 1

    // Özet sayılar ekrandaki sayfadan değil, süzgece uyan bütün kayıtlardan hesaplanır
    const now = new Date()
    const between = (from: Date, to: Date) =>
      prisma.parentMeeting.count({ where: { AND: [whereConditions, { meetingDate: { gte: from, lt: to } }] } })
    const y = now.getFullYear()
    const m = now.getMonth()

    const [meetings, total, thisMonth, thisYear] = await Promise.all([
      prisma.parentMeeting.findMany({
        where: whereConditions,
        include: {
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              grade: true,
              tcNumber: true,
              motherName: true,
              fatherName: true
            }
          }
        },
        orderBy: {
          meetingDate: "desc"
        },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit
      }),
      prisma.parentMeeting.count({ where: whereConditions }),
      between(new Date(Date.UTC(y, m, 1)), new Date(Date.UTC(y, m + 1, 1))),
      between(new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y + 1, 0, 1)))
    ])

    return NextResponse.json({
      meetings: Array.isArray(meetings) ? meetings : [],
      stats: { thisMonth, thisYear },
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit) || 1)
      }
    })
  } catch (error) {
    console.error("Error fetching parent meetings:", error)
    return NextResponse.json(
      { error: "Görüşmeler getirilirken hata oluştu" },
      { status: 500 }
    )
  }
}

// POST - Yeni görüşme ekle
export async function POST(request: NextRequest) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const body = await request.json()
    const { studentId, meetingDate, notes, counselorName, staffId } = body

    if (!studentId || !meetingDate || !notes) {
      return NextResponse.json(
        { error: "Öğrenci, görüşme tarihi ve notlar zorunludur" },
        { status: 400 }
      )
    }

    // ✅ Staff bilgisini çek (eğer staffId varsa)
    let finalCounselorName = counselorName || null
    if (staffId && !finalCounselorName) {
      try {
        const staff = await prisma.staff.findUnique({
          where: { id: staffId },
          select: { firstName: true, lastName: true },
        })
        if (staff) {
          finalCounselorName = `${staff.firstName} ${staff.lastName}`
        }
      } catch (err) {
        console.error("Error fetching staff:", err)
        // Hata durumunda counselorName null kalır
      }
    }

    const meeting = await prisma.parentMeeting.create({
      data: {
        studentId,
        meetingDate: new Date(meetingDate),
        notes,
        counselorName: finalCounselorName
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            grade: true,
            tcNumber: true
          }
        }
      }
    })

    return NextResponse.json(meeting, { status: 201 })
  } catch (error) {
    console.error("Error creating parent meeting:", error)
    return NextResponse.json(
      { error: "Görüşme oluşturulurken hata oluştu" },
      { status: 500 }
    )
  }
}

