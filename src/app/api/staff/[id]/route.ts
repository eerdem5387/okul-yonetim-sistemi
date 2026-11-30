import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { StaffDepartment } from "@prisma/client"
import { resolveStaffActor } from "@/lib/hr/actor"
import { hasPermission, resolveActorWithPermission } from "@/lib/permissions"

// GET - Tek personel getir
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveStaffActor(request)
  const params = await context.params
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 401 })
  }
  const canViewAll = await hasPermission(actor.staffId, actor.department, "staff", "view")
  if (!canViewAll && actor.staffId !== params.id) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const staff = await prisma.staff.findUnique({
      where: { id: params.id },
    })

    if (!staff) {
      return NextResponse.json(
        { error: "Personel bulunamadı" },
        { status: 404 }
      )
    }

    return NextResponse.json(staff)
  } catch (error) {
    console.error("Error fetching staff:", error)
    return NextResponse.json(
      { error: "Personel getirilirken hata oluştu" },
      { status: 500 }
    )
  }
}

// PUT - Personel güncelle
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveActorWithPermission(request, "staff", "edit")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const params = await context.params
    const body = await request.json()
    const {
      firstName,
      lastName,
      tcNumber,
      email,
      phone,
      department,
      position,
      subject,
      isActive,
      hireDate,
      notes,
      hasGeziAccess,
      hasIbAccess,
      branchIds,
    } = body

    if (!firstName || !lastName || !tcNumber || !department) {
      return NextResponse.json(
        { error: "Ad, soyad, TC kimlik no ve bölüm zorunludur" },
        { status: 400 }
      )
    }

    const updateData: Record<string, unknown> = {
      firstName,
      lastName,
      tcNumber,
      email: email || null,
      phone: phone || null,
      department: department as StaffDepartment,
      position: position || null,
      subject: subject || null,
      isActive: isActive !== undefined ? isActive : true,
      hireDate: hireDate ? new Date(hireDate) : null,
      notes: notes || null,
    }
    if (hasGeziAccess !== undefined) updateData.hasGeziAccess = hasGeziAccess === true
    if (hasIbAccess !== undefined) updateData.hasIbAccess = hasIbAccess === true

    await prisma.staff.update({
      where: { id: params.id },
      data: updateData,
    })

    if (Array.isArray(branchIds)) {
      const { syncStaffBranches } = await import("@/lib/branches")
      await syncStaffBranches(
        params.id,
        branchIds.map((id: unknown) => String(id))
      )
    }

    const staff = await prisma.staff.findUnique({
      where: { id: params.id },
      include: {
        branchLinks: { include: { branch: { select: { id: true, name: true } } } },
      },
    })

    return NextResponse.json(staff)
  } catch (error) {
    console.error("Error updating staff:", error)
    if (error instanceof Error && error.message.includes("Record to update not found")) {
      return NextResponse.json(
        { error: "Personel bulunamadı" },
        { status: 404 }
      )
    }
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "Bu TC kimlik numarası zaten kayıtlı" },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: "Personel güncellenirken hata oluştu" },
      { status: 500 }
    )
  }
}

// DELETE - Personel sil
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveActorWithPermission(request, "staff", "delete")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const params = await context.params
    // İhtar / talimat / duyuru kayıtları personelle birlikte silinmesin
    const noticeCount = await prisma.officialNotice.count({
      where: { OR: [{ recipientStaffId: params.id }, { senderStaffId: params.id }] },
    })
    if (noticeCount > 0) {
      return NextResponse.json(
        { error: `Bu personele ait ${noticeCount} resmi ileti kaydı var, silinemez. Kayıtların korunması için personeli pasife alın.` },
        { status: 409 }
      )
    }

    await prisma.staff.delete({
      where: { id: params.id },
    })

    return NextResponse.json({ message: "Personel başarıyla silindi" })
  } catch (error) {
    console.error("Error deleting staff:", error)
    if (error instanceof Error && error.message.includes("Record to delete does not exist")) {
      return NextResponse.json(
        { error: "Personel bulunamadı" },
        { status: 404 }
      )
    }
    return NextResponse.json(
      { error: "Personel silinirken hata oluştu" },
      { status: 500 }
    )
  }
}

