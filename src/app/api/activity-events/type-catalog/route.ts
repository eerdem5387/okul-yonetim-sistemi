import { NextRequest, NextResponse } from "next/server"
import { checkActivityAccess } from "@/lib/access-control"
import { prisma } from "@/lib/prisma"
import { getActiveAcademicYear } from "@/lib/activity-academic-year"
import { ACTIVITY_TYPE_GROUP_LABELS, getActivityTypeOptions } from "@/lib/activity-type-catalog"
import { newActivityDefaults } from "@/lib/activity-form-defaults"
import { curriculumWeekCount } from "@/lib/certificates/duration"
import { getSubtypeConfig, resolveSubtypeMufredat, type ActivityMainType, type SubtypeConfig } from "@/lib/activity-types-config"

/** Formun ihtiyaç duyduğu yapılandırma alanları (müfredat verisi hariç) */
const FORM_FIELDS = [
  "id",
  "label",
  "certificateType",
  "requiresScore",
  "requiresLanguageLevel",
  "requiresTeacher",
  "requiresExtraDocument",
  "formVariant",
  "showGeziTuru",
  "showGeziProgrami",
  "showUlasimTuru",
  "showNumberOfArtworks",
  "showVicePrincipal",
  "requiresArtworkDescription",
  "requiresParticipationPhoto",
  "artworkDescriptionLabel",
  "artworkDescriptionPlaceholder",
  "participationPhotoLabel",
  "activityTitleLabel",
  "activityTitlePlaceholder",
  "extraDocumentFieldLabel",
  "extraDocumentUploadType",
  "optionalExtraDocument",
  "showTournamentTotalParticipants",
  "showTournamentPlacement",
  "descriptionFieldLabel",
  "descriptionPlaceholder",
  "showProjectPurpose",
  "showProjectAchievementLevel",
  "requireProjectOutcome",
  "outcomeFieldLabel",
  "outcomePlaceholder",
  "showParticipantProjectRole",
  "programmeName",
] as const satisfies readonly (keyof SubtypeConfig)[]

function formConfig(cfg: SubtypeConfig) {
  const out: Record<string, unknown> = {}
  for (const k of FORM_FIELDS) if (cfg[k] !== undefined) out[k] = cfg[k]
  return out
}

/**
 * GET /api/activity-events/type-catalog
 * Mobil uygulamanın "Faaliyet Ekle" ekranı ve formu için faaliyet türü kataloğu (web ile aynı kaynak):
 * gruplar, okunur adlar, form kuralları ve aktif akademik yıla göre akıllı varsayılanlar.
 * ?mainType=EGITIM&subtype=x[&date=YYYY-MM-DD] → ayrıca o türün (tarihteki) haftalık müfredatı.
 */
export async function GET(request: NextRequest) {
  const { hasAccess } = await checkActivityAccess(request)
  if (!hasAccess) return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })

  try {
    const active = await getActiveAcademicYear()
    const range = active
      ? await prisma.academicYear.findUnique({ where: { id: active.id }, select: { startDate: true, endDate: true } })
      : null
    const activeRange =
      range?.startDate && range?.endDate
        ? { startDate: range.startDate.toISOString(), endDate: range.endDate.toISOString() }
        : null

    const options = getActivityTypeOptions().map((o) => ({
      key: o.key,
      mainType: o.mainType,
      subtypeId: o.subtypeId,
      label: o.label,
      mainLabel: o.mainLabel,
      hint: o.hint,
      group: o.group,
      keywords: o.config.keywords ?? [],
      config: formConfig(o.config),
      defaults: newActivityDefaults(o.mainType, o.config, activeRange),
      curriculumWeeks: curriculumWeekCount(resolveSubtypeMufredat(o.config, activeRange?.startDate)?.mufredat),
    }))

    const { searchParams } = new URL(request.url)
    const mainType = searchParams.get("mainType")?.toUpperCase()
    const subtype = searchParams.get("subtype")
    let curriculum: { title: string; academicYear: string | null; weeks: { ay?: string; hafta: string; konu: string; icerik: string }[] } | null =
      null
    if (mainType && subtype) {
      const cfg = getSubtypeConfig(mainType as ActivityMainType, subtype)
      const m = resolveSubtypeMufredat(cfg, searchParams.get("date") || activeRange?.startDate)
      if (m?.mufredat.length) {
        curriculum = {
          title: m.mufredatBaslik,
          academicYear: m.akademikYil,
          weeks: m.mufredat.map((r) => ({ ay: r.ay, hafta: String(r.hafta), konu: r.konu, icerik: r.icerik })),
        }
      }
    }

    return NextResponse.json({
      groups: Object.entries(ACTIVITY_TYPE_GROUP_LABELS).map(([key, v]) => ({ key, ...v })),
      options,
      activeRange,
      curriculum,
    })
  } catch (error) {
    console.error("GET /api/activity-events/type-catalog error:", error)
    return NextResponse.json({ error: "Faaliyet türleri alınamadı" }, { status: 500 })
  }
}
