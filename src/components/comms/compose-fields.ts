import { autoLabel, missingAutos, missingFills, type AutoKey, type AutoValues, type FillValues } from "@/lib/comms/placeholders"
import { deptLabel, fullName } from "./shared"
import type { ComposeDraft } from "./ComposeNotice"

export type ComposeRecipient = {
  id: string; firstName: string; lastName: string; department: string; subject?: string | null; position?: string | null
}

export type ComposeContext = {
  recipients: ComposeRecipient[]
  labels: string[]
  autos: AutoKey[]
  autoOf: (r: ComposeRecipient) => AutoValues
}

export function recipientAuto(r: ComposeRecipient, sender: AutoValues): AutoValues {
  return { ...sender, ALICI_AD_SOYAD: fullName(r), GOREV: r.position?.trim() || deptLabel(r.department), BRANS: r.subject?.trim() || "" }
}

/** İhtarda alanlar varsayılan olarak kişiye göre ayrı girilir */
export function isPerPerson(d: ComposeDraft, label: string, count: number) {
  return count > 1 && (d.perPerson[label] ?? d.type === "IHTAR")
}

export function fillsFor(d: ComposeDraft, ctx: ComposeContext, r: ComposeRecipient): FillValues {
  return Object.fromEntries(
    ctx.labels.map((l) => [l, (isPerPerson(d, l, ctx.recipients.length) ? d.recipientFields[r.id]?.[l] : d.fields[l]) ?? ""])
  )
}

export function problemFor(d: ComposeDraft, ctx: ComposeContext, r: ComposeRecipient) {
  return [
    ...missingFills(ctx.labels, fillsFor(d, ctx, r)).map((label) => ({ label, auto: false })),
    ...missingAutos(ctx.autos, ctx.autoOf(r)).map((k) => ({ label: `${autoLabel(k)} kayıtlı değil`, auto: true })),
  ]
}

/** Yalnızca gerçekten seçili kişilerin değerleri gönderilir */
export function fieldsPayload(d: ComposeDraft, ctx: ComposeContext) {
  return { recipientFields: Object.fromEntries(ctx.recipients.map((r) => [r.id, fillsFor(d, ctx, r)])) }
}
