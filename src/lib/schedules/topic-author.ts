import type { StaffActor } from "@/lib/hr/actor"

/** ÖÇG konusunu giren personel: programa yazılır, etüt bitince geçmişe kopyalanır. */
export function topicAuthor(actor: StaffActor) {
  const name = `${actor.firstName ?? ""} ${actor.lastName ?? ""}`.trim()
  return {
    topicSetById: actor.staffId || null,
    topicSetByName: name || null,
    topicSetAt: new Date(),
  }
}
