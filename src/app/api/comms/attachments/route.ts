import { NextResponse, after } from "next/server"
import type { NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { AttachmentError, purgeStaleDrafts, saveDraftAttachment } from "@/lib/comms/attachments"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** İhtar, talimat, duyuru, sınıf duyurusu ve talep için dosya yükler; dönen id gönderimde attachmentIds ile verilir. */
export async function POST(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  if (!file || typeof file === "string") return NextResponse.json({ error: "Dosya bulunamadı" }, { status: 400 })

  try {
    // Mobil, Türkçe karakterli adı ayrı alanda gönderir (dosya başlığında bozulabiliyor)
    const name = form?.get("name")
    const attachment = await saveDraftAttachment(actor.staffId, file, typeof name === "string" ? name : undefined)
    after(() => purgeStaleDrafts().catch((e) => console.error("[comms/attachments] temizlik", e)))
    return NextResponse.json({ attachment }, { status: 201 })
  } catch (e) {
    if (e instanceof AttachmentError) return NextResponse.json({ error: e.message }, { status: 400 })
    console.error("[comms/attachments] yükleme", e)
    return NextResponse.json({ error: "Dosya yüklenemedi. Yeniden deneyin." }, { status: 500 })
  }
}
