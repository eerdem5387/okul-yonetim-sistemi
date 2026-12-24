import type { NextRequest } from "next/server"
import { requireStaff, requireStaffAccess } from "@/lib/auth/api-guard"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { normalizeClubGradeLevels } from "@/lib/club-grade-levels"
import { instructorSelect } from "@/lib/clubs/access"

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    // Üye listesi öğrenci TC'lerini içerir: yalnızca personel
    const authGuard = await requireStaff(request as unknown as NextRequest)
    if (!authGuard.ok) return authGuard.response
    try {
        const params = await context.params
        const club = await prisma.club.findUnique({
            where: { id: params.id },
            include: {
                instructor: { select: instructorSelect },
                selections: {
                    include: {
                        student: {
                            select: {
                                id: true,
                                firstName: true,
                                lastName: true,
                                tcNumber: true,
                                grade: true
                            }
                        }
                    }
                },
                membershipRequests: {
                    where: { status: "PENDING" },
                    include: {
                        student: {
                            select: { id: true, firstName: true, lastName: true, grade: true },
                        },
                        requestedBy: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                    orderBy: { createdAt: "desc" },
                },
            }
        })

        if (!club) {
            return NextResponse.json({ error: "Kulüp bulunamadı." }, { status: 404 })
        }

        return NextResponse.json(club)
    } catch (error) {
        console.error("Error fetching club:", error)
        return NextResponse.json({ error: "Kulüp yüklenemedi." }, { status: 500 })
    }
}

export async function PUT(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const authGuard = await requireStaffAccess(request as unknown as NextRequest, { module: "clubs", action: "edit" })
    if (!authGuard.ok) return authGuard.response
    try {
        const params = await context.params
        const body = await request.json()
        const { name, description, capacity, gradeLevels, instructorId, exemptFromSelectionLimit } = body
        const levels = normalizeClubGradeLevels(gradeLevels)
        if (levels.length === 0) {
            return NextResponse.json({ error: "En az bir sınıf düzeyi seçin" }, { status: 400 })
        }

        const club = await prisma.club.update({
            where: { id: params.id },
            data: {
                name,
                description,
                capacity: parseInt(capacity),
                gradeLevels: levels,
                ...(instructorId !== undefined
                  ? { instructorId: instructorId ? String(instructorId) : null }
                  : {}),
                ...(exemptFromSelectionLimit !== undefined
                  ? { exemptFromSelectionLimit: Boolean(exemptFromSelectionLimit) }
                  : {}),
            },
            include: { instructor: { select: instructorSelect } },
        })

        return NextResponse.json(club)
    } catch (error) {
        console.error("Error updating club:", error)
        return NextResponse.json({ error: "Kulüp güncellenemedi." }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const authGuard = await requireStaffAccess(request as unknown as NextRequest, { module: "clubs", action: "delete" })
    if (!authGuard.ok) return authGuard.response
    try {
        const params = await context.params

        await prisma.clubSelection.deleteMany({
            where: { clubId: params.id }
        })

        await prisma.club.delete({
            where: { id: params.id }
        })

        return NextResponse.json({ success: true, message: "Kulüp başarıyla silindi" })
    } catch (error) {
        console.error("Error deleting club:", error)
        if (error instanceof Error && error.message.includes("Record to delete does not exist")) {
            return NextResponse.json({ error: "Kulüp bulunamadı" }, { status: 404 })
        }
        return NextResponse.json({ error: "Kulüp silinirken bir hata oluştu" }, { status: 500 })
    }
}
