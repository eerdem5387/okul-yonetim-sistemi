import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { resolveChatActor } from "@/lib/comms/identity"
import {
  canCreateClassGroup,
  canDeleteComms,
  canCreateRequest,
  canManageTemplates,
  canSendClassAnnouncement,
  canSendOfficialNotice,
  isRequestApprover,
} from "@/lib/comms/access"
import { parentBadges, staffBadges } from "@/lib/comms/unread"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const chat = await resolveChatActor(request)
  if (!chat) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  if (chat.kind === "parent") {
    const b = await parentBadges(chat.parentId)
    return NextResponse.json({
      actor: { kind: "parent", id: chat.parentId, displayName: chat.displayName },
      capabilities: {
        sendOfficial: false,
        sendClassAnnouncement: false,
        manageTemplates: false,
        approveRequests: false,
        createClassGroup: false,
        createRequest: false,
        deleteComms: false,
        showInbox: false,
        viewAllNotices: false,
      },
      badges: {
        unreadNotices: 0,
        pendingRequests: 0,
        decidedRequests: 0,
        unreadAnnouncements: b.unreadAnnouncements,
        unreadMessages: b.unreadMessages,
      },
    })
  }

  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const approveRequests = isRequestApprover(actor.department)
  const badges = await staffBadges(actor)

  return NextResponse.json({
    actor: {
      kind: "staff",
      id: actor.staffId,
      department: actor.department,
      name: `${actor.firstName} ${actor.lastName}`.trim(),
    },
    capabilities: {
      sendOfficial: canSendOfficialNotice(actor.department),
      sendClassAnnouncement: canSendClassAnnouncement(actor.department),
      manageTemplates: canManageTemplates(actor.department),
      approveRequests,
      createClassGroup: canCreateClassGroup(actor.department),
      // Müdür hem personelin taleplerini yanıtlar hem kurucuya talep açar
      createRequest: canCreateRequest(actor.department),
      deleteComms: canDeleteComms(actor.department),
      // Müdür ve kurucu da ileti alabilir; yalnızca sistem yöneticisi alıcı değildir
      showInbox: actor.department !== "SUPER_ADMIN",
      // Yönetim personele giden tüm gönderimleri izler; kurucu istisnasız hepsini görür
      viewAllNotices: approveRequests,
    },
    badges: { ...badges, unreadAnnouncements: 0 },
  })
}
