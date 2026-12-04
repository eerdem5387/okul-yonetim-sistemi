import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcrypt"
import { resolveActorWithPermission } from "@/lib/permissions"
import { parseIbViewerAccountInput, toSafeIbViewer } from "@/lib/ib-viewer-accounts"

function isNotFound(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025"
}

// PUT - IB Viewer güncelle (yalnızca gönderilen alanlar değişir)
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveActorWithPermission(request, "ib_viewer_accounts", "edit")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const params = await context.params
    const parsed = parseIbViewerAccountInput(await request.json().catch(() => null), "update")
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    const { password, ...rest } = parsed.data

    if (rest.username) {
      const existing = await prisma.iBViewer.findFirst({
        where: { username: rest.username, NOT: { id: params.id } },
        select: { id: true },
      })
      if (existing) {
        return NextResponse.json({ error: "Bu kullanıcı adı zaten kullanılıyor" }, { status: 400 })
      }
    }

    const viewer = await prisma.iBViewer.update({
      where: { id: params.id },
      data: {
        ...rest,
        ...(password ? { password: await bcrypt.hash(password, 10) } : {}),
      },
    })

    return NextResponse.json(toSafeIbViewer(viewer))
  } catch (error) {
    if (isNotFound(error)) {
      return NextResponse.json({ error: "IB Viewer bulunamadı" }, { status: 404 })
    }
    console.error("Error updating IB viewer:", error)
    return NextResponse.json({ error: "IB Viewer güncellenemedi" }, { status: 500 })
  }
}

// DELETE - IB Viewer hesabını sil (yalnızca giriş hesabı; faaliyet/öğrenci verisine dokunmaz)
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveActorWithPermission(request, "ib_viewer_accounts", "delete")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const params = await context.params
    await prisma.iBViewer.delete({ where: { id: params.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (isNotFound(error)) {
      return NextResponse.json({ error: "IB Viewer bulunamadı" }, { status: 404 })
    }
    console.error("Error deleting IB viewer:", error)
    return NextResponse.json({ error: "IB Viewer silinemedi" }, { status: 500 })
  }
}
