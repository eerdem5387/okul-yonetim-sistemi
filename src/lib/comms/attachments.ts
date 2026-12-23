import { del, put } from "@vercel/blob"
import { randomUUID } from "crypto"
import { prisma } from "@/lib/prisma"
import type { CommsActor } from "@/lib/comms/identity"
import { decidableRequestsWhere, isCommsManager, visibleNoticesWhere } from "@/lib/comms/access"
import { resolveGroupAccess } from "@/lib/comms/groups"
import {
  ATTACHMENT_LIMITS,
  ATTACHMENT_MIME,
  attachmentProblem,
  attachmentTotalProblem,
  fileExt,
} from "@/lib/comms/attachment-rules"

export type AttachmentOwner = "notice" | "announcement" | "request"
export type AttachmentDto = { id: string; name: string; mimeType: string; size: number }

const DRAFT_TTL_MS = 86_400_000
const DRAFT_MAX = 30
const DTO_SELECT = { id: true, name: true, mimeType: true, size: true } as const

/** Kullanıcıya gösterilecek, 4xx dönülecek hata */
export class AttachmentError extends Error {}

function cleanName(raw: string): string {
  const base = raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e"<>|*?]/g, "")
    .split(/[\\/]/)
    .pop()!
    .trim()
  const ext = fileExt(base)
  const stem = (ext ? base.slice(0, -(ext.length + 1)) : base).trim().slice(0, 100) || "dosya"
  return ext ? `${stem}.${ext}` : stem
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v)

/** Fotoğrafın gerçek türü; telefonlar bazen JPEG'i .png adıyla verir */
function imageExt(b: Uint8Array): string | null {
  if (starts(b, [0x89, 0x50, 0x4e, 0x47])) return "png"
  if (starts(b, [0xff, 0xd8, 0xff])) return "jpg"
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return "webp"
  return null
}

/** Uzantısı değiştirilmiş dosyayı (ör. .pdf yapılmış program) ayıklar */
function contentMatches(ext: string, b: Uint8Array): boolean {
  switch (ext) {
    case "pdf":
      // Bazı tarayıcılar başlığın önüne birkaç bayt ekler
      return Buffer.from(b.subarray(0, 1024)).includes("%PDF-")
    case "xlsx":
    case "docx":
    case "pptx":
      // Parola korumalı Office dosyaları OLE kabıyla gelir
      return starts(b, [0x50, 0x4b]) || starts(b, [0xd0, 0xcf, 0x11, 0xe0])
    case "xls":
    case "doc":
    case "ppt":
      // Program çıktısı .xls dosyaları çoğu zaman HTML/metin olur; yalnızca çalıştırılabilir dosya reddedilir
      return !starts(b, [0x4d, 0x5a]) && !starts(b, [0x7f, 0x45, 0x4c, 0x46])
    default:
      return !starts(b, [0x4d, 0x5a]) && !starts(b, [0x7f, 0x45, 0x4c, 0x46])
  }
}

/** Taslak eki depoya yazar; ileti gönderilince sahibine bağlanır. */
export async function saveDraftAttachment(staffId: string, file: File, givenName?: string): Promise<AttachmentDto> {
  let name = cleanName(givenName || file.name || "dosya")
  const problem = attachmentProblem(name, file.size)
  if (problem) throw new AttachmentError(problem)
  const drafts = await prisma.commsAttachment.count({ where: { uploaderStaffId: staffId, ownerId: null } })
  if (drafts >= DRAFT_MAX) throw new AttachmentError("Gönderilmemiş çok fazla dosya yüklediniz. Kullanmadıklarınızı kaldırın.")

  const bytes = Buffer.from(await file.arrayBuffer())
  let ext = fileExt(name)
  if (ATTACHMENT_MIME[ext].startsWith("image/")) {
    const actual = imageExt(bytes)
    if (!actual) throw new AttachmentError(`“${name}” açılamıyor; dosya bozuk veya fotoğraf değil.`)
    if (ATTACHMENT_MIME[actual] !== ATTACHMENT_MIME[ext]) {
      name = `${name.slice(0, -(ext.length + 1))}.${actual}`
      ext = actual
    }
  } else if (!contentMatches(ext, bytes)) {
    throw new AttachmentError(`“${name}” açılamıyor; içeriği .${ext} dosyasına benzemiyor.`)
  }
  const mimeType = ATTACHMENT_MIME[ext]
  const blob = await put(`comms-ekler/${randomUUID()}.${ext}`, bytes, {
    access: "public",
    contentType: mimeType,
    addRandomSuffix: true,
  })
  try {
    return await prisma.commsAttachment.create({
      data: { uploaderStaffId: staffId, name, mimeType, size: bytes.length, url: blob.url },
      select: DTO_SELECT,
    })
  } catch (e) {
    await del(blob.url).catch(() => undefined)
    throw e
  }
}

export function readAttachmentIds(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.map(String).filter(Boolean))] : []
}

/** Göndermeden önce: dosyalar bu kişinin mi, sınırlar içinde mi? */
export async function assertDraftAttachments(ids: string[], staffId: string) {
  if (!ids.length) return
  const rows = await prisma.commsAttachment.findMany({
    where: { id: { in: ids.slice(0, ATTACHMENT_LIMITS.count + 1) }, uploaderStaffId: staffId, ownerId: null },
    select: { size: true },
  })
  if (ids.length <= ATTACHMENT_LIMITS.count && rows.length !== ids.length) {
    throw new AttachmentError("Eklenen dosyalardan biri artık yok veya daha önce gönderilmiş. Dosyayı kaldırıp yeniden ekleyin.")
  }
  const last = rows.pop()
  const problem = last ? attachmentTotalProblem(rows, last.size) : null
  if (problem) throw new AttachmentError(problem)
}

/** Dosyaları gönderime bağlar; bir dosya iki gönderime giremez. */
export async function claimAttachments(ids: string[], staffId: string, ownerType: AttachmentOwner, ownerId: string) {
  if (!ids.length) return
  const res = await prisma.commsAttachment.updateMany({
    where: { id: { in: ids }, uploaderStaffId: staffId, ownerId: null },
    data: { ownerType, ownerId },
  })
  if (res.count !== ids.length) {
    await releaseAttachments(ownerType, ownerId)
    throw new AttachmentError("Eklenen dosyalardan biri daha önce gönderilmiş. Gönderilenleri kontrol edin.")
  }
}

/** Gönderim kaydı oluşmazsa dosyalar taslağa döner */
export async function releaseAttachments(ownerType: AttachmentOwner, ownerId: string) {
  await prisma.commsAttachment.updateMany({ where: { ownerType, ownerId }, data: { ownerType: null, ownerId: null } })
}

export async function attachmentsByOwner(ownerType: AttachmentOwner, ownerIds: string[]): Promise<Map<string, AttachmentDto[]>> {
  const map = new Map<string, AttachmentDto[]>()
  const ids = [...new Set(ownerIds)]
  if (!ids.length) return map
  const rows = await prisma.commsAttachment.findMany({
    where: { ownerType, ownerId: { in: ids } },
    select: { ...DTO_SELECT, ownerId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  for (const { ownerId, ...dto } of rows) {
    const list = map.get(ownerId!)
    if (list) list.push(dto)
    else map.set(ownerId!, [dto])
  }
  return map
}

/** Kaydı kalıcı silinen duyuru / talebin dosyaları depodan da silinir; hata asıl işlemi bozmaz. */
export async function deleteAttachmentsOf(ownerType: AttachmentOwner, ownerIds: string[]) {
  if (!ownerIds.length) return
  try {
    const rows = await prisma.commsAttachment.findMany({
      where: { ownerType, ownerId: { in: ownerIds } },
      select: { id: true, url: true },
    })
    if (!rows.length) return
    await prisma.commsAttachment.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
    await del(rows.map((r) => r.url))
  } catch (e) {
    console.error("[comms/attachments] dosya silinemedi", e)
  }
}

/** Kullanıcının vazgeçtiği taslak dosya */
export async function deleteDraftAttachment(id: string, staffId: string): Promise<boolean> {
  const row = await prisma.commsAttachment.findUnique({ where: { id }, select: { url: true } })
  // Koşullu silme: aynı anda gönderilen dosya silinmez
  const res = await prisma.commsAttachment.deleteMany({ where: { id, uploaderStaffId: staffId, ownerId: null } })
  if (!row || !res.count) return false
  await del(row.url).catch((e) => console.error("[comms/attachments] taslak silinemedi", e))
  return true
}

/** Gönderilmeden bırakılmış dosyalar depoda birikmesin */
export async function purgeStaleDrafts() {
  const cutoff = new Date(Date.now() - DRAFT_TTL_MS)
  const rows = await prisma.commsAttachment.findMany({
    where: { ownerId: null, createdAt: { lt: cutoff } },
    select: { id: true, uploaderStaffId: true },
    take: 50,
  })
  for (const r of rows) await deleteDraftAttachment(r.id, r.uploaderStaffId)
}

/** İletiyi görebilen dosyayı da indirebilir; PDF çıktısıyla aynı kurallar. */
export async function findAttachmentForActor(id: string, actor: CommsActor) {
  const file = await prisma.commsAttachment.findUnique({ where: { id } })
  if (!file) return null
  if (!file.ownerId) return actor.kind === "staff" && file.uploaderStaffId === actor.staffId ? file : null

  if (file.ownerType === "announcement") {
    const ann = await prisma.classAnnouncement.findUnique({ where: { id: file.ownerId }, select: { classGroupId: true } })
    return ann && (await resolveGroupAccess(ann.classGroupId, actor)) ? file : null
  }
  if (actor.kind !== "staff") return null
  if (file.ownerType === "notice") {
    const row = await prisma.officialNotice.findFirst({
      where: {
        batchId: file.ownerId,
        // Yönetim geri çekilmiş iletinin ekine de (denetim için) erişir
        OR: [
          { recipientStaffId: actor.staffId, deletedAt: null },
          { ...visibleNoticesWhere(actor), ...(isCommsManager(actor.department) ? {} : { deletedAt: null }) },
        ],
      },
      select: { id: true },
    })
    return row ? file : null
  }
  if (file.ownerType === "request") {
    const decidable = decidableRequestsWhere(actor.department)
    const row = await prisma.staffCommsRequest.findFirst({
      where: { id: file.ownerId, OR: [{ requesterStaffId: actor.staffId }, ...(decidable ? [decidable] : [])] },
      select: { id: true },
    })
    return row ? file : null
  }
  return null
}

export async function fetchAttachmentBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" })
  if (!res.ok) throw new Error(`Ek dosya okunamadı (${res.status})`)
  return Buffer.from(await res.arrayBuffer())
}
