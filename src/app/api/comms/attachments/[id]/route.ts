import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { resolveCommsActor } from "@/lib/comms/identity"
import { deleteDraftAttachment, fetchAttachmentBytes, findAttachmentForActor } from "@/lib/comms/attachments"
import { fileExt } from "@/lib/comms/attachment-rules"

export const dynamic = "force-dynamic"
export const maxDuration = 60

type Ctx = { params: Promise<{ id: string }> }

/** Eki indirir (personel ve veli); yalnızca iletiyi görebilenler. */
export async function GET(request: NextRequest, context: Ctx) {
  const actor = await resolveCommsActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const { id } = await context.params
  const file = await findAttachmentForActor(id, actor)
  if (!file) return NextResponse.json({ error: "Dosya bulunamadı" }, { status: 404 })

  try {
    const bytes = await fetchAttachmentBytes(file.url)
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `attachment; filename="dosya.${fileExt(file.name)}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    })
  } catch (e) {
    console.error("[comms/attachments] indirme", e)
    return NextResponse.json({ error: "Dosya şu an indirilemiyor. Yeniden deneyin." }, { status: 502 })
  }
}

/** Gönderilmemiş dosyayı kaldırır. Gönderilmiş ek değiştirilemez. */
export async function DELETE(request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const { id } = await context.params
  if (!(await deleteDraftAttachment(id, actor.staffId))) {
    return NextResponse.json({ error: "Dosya bulunamadı veya gönderilmiş" }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
}
