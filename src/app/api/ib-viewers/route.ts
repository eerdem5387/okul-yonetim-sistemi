import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcrypt"
import { resolveActorWithPermission } from "@/lib/permissions"
import { parseIbViewerAccountInput, toSafeIbViewer } from "@/lib/ib-viewer-accounts"

// GET - IB Viewer listesi
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "ib_viewer_accounts", "view")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const viewers = await prisma.iBViewer.findMany({ orderBy: { createdAt: "desc" } })
    return NextResponse.json(viewers.map(toSafeIbViewer))
  } catch (error) {
    console.error("Error fetching IB viewers:", error)
    return NextResponse.json({ error: "IB Viewer listesi alınamadı" }, { status: 500 })
  }
}

// POST - Yeni IB Viewer oluştur
export async function POST(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "ib_viewer_accounts", "create")
  if (!actor) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const parsed = parseIbViewerAccountInput(await request.json().catch(() => null), "create")
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    const { username, password, fullName, email, organization, isActive } = parsed.data

    const existing = await prisma.iBViewer.findUnique({ where: { username: username! } })
    if (existing) {
      return NextResponse.json({ error: "Bu kullanıcı adı zaten kullanılıyor" }, { status: 400 })
    }

    const viewer = await prisma.iBViewer.create({
      data: {
        username: username!,
        password: await bcrypt.hash(password!, 10),
        fullName: fullName!,
        email: email ?? null,
        organization: organization ?? null,
        ...(isActive !== undefined ? { isActive } : {}),
      },
    })

    return NextResponse.json(toSafeIbViewer(viewer))
  } catch (error) {
    console.error("Error creating IB viewer:", error)
    return NextResponse.json({ error: "IB Viewer oluşturulamadı" }, { status: 500 })
  }
}
