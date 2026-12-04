/**
 * IB Viewer'ın 4 ana faaliyet türü (Eğitim, Etkinlik, Spor, Yarışma).
 * ActivityEvent.mainType → bu türler eşlemesi: src/lib/activity-main-type-to-ib-viewer.ts
 */

export const IB_MAIN_TYPES = ["education", "event", "sport", "competition"] as const
export type IbMainType = (typeof IB_MAIN_TYPES)[number]

export const IB_MAIN_TYPE_LABELS: Record<IbMainType, string> = {
  education: "Eğitim",
  event: "Etkinlik",
  sport: "Spor",
  competition: "Yarışma",
}
