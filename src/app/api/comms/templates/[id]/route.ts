import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { analyzeTemplate, scopeOfKind } from "@/lib/comms/placeholders"
import { canManageTemplates } from "@/lib/comms/access"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!canManageTemplates(actor.department)) {
    return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  }
  const { id } = await context.params
  const body = await request.json().catch(() => null)
  const data: { title?: string; body?: string; isActive?: boolean } = {}
  if (typeof body?.title === "string") data.title = body.title.trim()
  if (typeof body?.body === "string") data.body = body.body.trim()
  if (typeof body?.isActive === "boolean") data.isActive = body.isActive
  if (!Object.keys(data).length) {
    return NextResponse.json({ error: "Güncellenecek alan yok" }, { status: 400 })
  }
  if (data.title === "" || data.body === "") {
    return NextResponse.json({ error: "Başlık ve metin boş olamaz" }, { status: 400 })
  }
  const current = await prisma.commsTemplate.findUnique({ where: { id } })
  if (!current) return NextResponse.json({ error: "Şablon bulunamadı" }, { status: 404 })
  const unknown = analyzeTemplate(scopeOfKind(current.kind), data.title ?? "", data.body ?? "").unknown
  if (unknown.length) {
    return NextResponse.json({ error: `Bu şablon türünde kullanılamayan alan: ${unknown.join(", ")}` }, { status: 400 })
  }
  const template = await prisma.commsTemplate.update({ where: { id }, data })
  return NextResponse.json({ template })
}

export async function DELETE(_request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(_request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!canManageTemplates(actor.department)) {
    return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  }
  const { id } = await context.params
  await prisma.commsTemplate.update({ where: { id }, data: { isActive: false } })
  return NextResponse.json({ ok: true })
}
