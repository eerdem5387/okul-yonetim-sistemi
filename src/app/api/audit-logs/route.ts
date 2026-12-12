import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveActorWithPermission } from "@/lib/permissions"

const PAGE = 50

/**
 * İşlem geçmişi. Süzgeçler: model, recordId, actorId, action, from, to (YYYY-MM-DD), q (kişi adı).
 * Sayfalama: cursor (son kaydın id'si).
 */
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "audit_log", "view")
  if (!actor) return NextResponse.json({ error: "Bu ekran için yetkiniz yok" }, { status: 403 })

  const sp = request.nextUrl.searchParams
  const where: Prisma.AuditLogWhereInput = {}
  const model = sp.get("model")
  if (model) where.model = model
  const recordId = sp.get("recordId")
  if (recordId) where.recordId = recordId
  const actorId = sp.get("actorId")
  if (actorId) where.actorId = actorId
  const action = sp.get("action")
  if (action === "delete") where.action = { in: ["delete", "deleteMany"] }
  else if (action === "create") where.action = { in: ["create", "createMany", "createManyAndReturn"] }
  else if (action === "update") where.action = { in: ["update", "updateMany", "upsert"] }
  const q = sp.get("q")?.trim()
  if (q) where.actorName = { contains: q, mode: "insensitive" }
  const from = sp.get("from")
  const to = sp.get("to")
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: new Date(`${from}T00:00:00+03:00`) } : {}),
      ...(to ? { lte: new Date(`${to}T23:59:59.999+03:00`) } : {}),
    }
  }

  const cursor = sp.get("cursor")
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })
  const hasMore = rows.length > PAGE
  const items = hasMore ? rows.slice(0, PAGE) : rows
  return NextResponse.json({ items, nextCursor: hasMore ? items[items.length - 1].id : null })
}
