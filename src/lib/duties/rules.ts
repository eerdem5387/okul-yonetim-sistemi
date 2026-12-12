/**
 * Sorumluluk takibi kuralları: anahtarlar, adlar ve varsayılan eşikler (Prisma'sız; istemci de kullanır).
 * Eşikler Ayarlar > Sorumluluk Kuralları'ndan değiştirilir (AppSetting "duties.rules").
 */

export const TEACHER_RULES = ["attendance", "homework", "neredeyiz", "comments"] as const
export const COUNSELOR_RULES = ["parent_meetings", "early_warning", "exams", "counselor_comments"] as const
export type DutyRuleKey = (typeof TEACHER_RULES)[number] | (typeof COUNSELOR_RULES)[number]
export const ALL_RULES: DutyRuleKey[] = [...TEACHER_RULES, ...COUNSELOR_RULES]

export type DutyStatus = "ok" | "soon" | "late" | "critical" | "none"

export const DUTY_RULE_LABELS: Record<DutyRuleKey, string> = {
  attendance: "Yoklama",
  homework: "Ödevlendirme",
  neredeyiz: "Neredeyiz konu takibi",
  comments: "Öğrenci görüşü",
  parent_meetings: "Veli görüşmesi",
  early_warning: "Erken uyarı takibi",
  exams: "Sınav sonuçları",
  counselor_comments: "Öğrenci görüşü (rehberlik)",
}

export const DUTY_RULE_HINTS: Record<DutyRuleKey, string> = {
  attendance: "Ders programındaki her ders için aynı gün yoklama alınması",
  homework: "Girilen her sınıfa düzenli ödev verilmesi ve teslimlerin işaretlenmesi",
  neredeyiz: "Müfredat konularının planlanan haftada işaretlenmesi",
  comments: "Girilen sınıflardaki her öğrenciye dönemde en az bir görüş",
  parent_meetings: "Sorumlu sınıflardaki her öğrencinin velisiyle dönemde en az bir görüşme",
  early_warning: "Erken uyarı listesindeki öğrenciyle kısa sürede görüşülmesi",
  exams: "Yapılan sınavın okutulup kontrol edilerek yayınlanması",
  counselor_comments: "Sorumlu sınıflardaki her öğrenciye dönemde en az bir görüş",
}

export type DutyRuleConfig = {
  enabled: boolean
  /** Hatırlatma (kişiye) */
  remind: boolean
  /** Eşik aşılınca yöneticiye bildirim */
  escalate: boolean
  /** Kurala özgü eşikler */
  params: Record<string, number>
}

export type DutyRulesSettings = Record<DutyRuleKey, DutyRuleConfig>

export const DUTY_PARAM_LABELS: Record<string, string> = {
  graceHours: "Ders bitiminden sonra hatırlatma (saat)",
  escalateAfterDays: "Yöneticiye bildirme (ders günü sonra)",
  intervalDays: "Sınıf başına ödev aralığı (gün)",
  markWithinDays: "Teslim tarihinden sonra işaretleme süresi (gün)",
  remindAtPct: "Dönemin yüzde kaçında hatırlat",
  warnAtPct: "Dönemin yüzde kaçında uyar",
  lateDaysCritical: "Kritik gecikme (ders günü)",
  followUpDays: "Görüşme süresi (gün)",
  riskThreshold: "Erken uyarı puan eşiği",
  publishWithinDays: "Sınavdan sonra yayın süresi (gün)",
}

export const DEFAULT_DUTY_RULES: DutyRulesSettings = {
  attendance: { enabled: true, remind: true, escalate: true, params: { graceHours: 2, escalateAfterDays: 1 } },
  homework: { enabled: true, remind: true, escalate: false, params: { intervalDays: 7, markWithinDays: 3 } },
  neredeyiz: { enabled: true, remind: true, escalate: true, params: { lateDaysCritical: 5 } },
  comments: { enabled: true, remind: true, escalate: false, params: { remindAtPct: 50, warnAtPct: 80 } },
  parent_meetings: { enabled: true, remind: true, escalate: false, params: { remindAtPct: 50, warnAtPct: 80 } },
  early_warning: { enabled: true, remind: true, escalate: true, params: { followUpDays: 7, riskThreshold: 50 } },
  exams: { enabled: true, remind: true, escalate: true, params: { publishWithinDays: 5 } },
  counselor_comments: { enabled: true, remind: true, escalate: false, params: { remindAtPct: 50, warnAtPct: 80 } },
}

export const DUTY_SETTINGS_KEY = "duties.rules"

/** Kayıtlı ayarı varsayılanlarla birleştirir (eksik kural / parametre varsayılandan gelir). */
export function mergeDutyRules(saved: unknown): DutyRulesSettings {
  const out = structuredClone(DEFAULT_DUTY_RULES)
  if (!saved || typeof saved !== "object") return out
  for (const key of ALL_RULES) {
    const s = (saved as Record<string, Partial<DutyRuleConfig>>)[key]
    if (!s || typeof s !== "object") continue
    const d = out[key]
    if (typeof s.enabled === "boolean") d.enabled = s.enabled
    if (typeof s.remind === "boolean") d.remind = s.remind
    if (typeof s.escalate === "boolean") d.escalate = s.escalate
    for (const p of Object.keys(d.params)) {
      const v = Number(s.params?.[p])
      if (Number.isFinite(v) && v >= 0) d.params[p] = v
    }
  }
  return out
}

export const DUTY_STATUS_LABELS: Record<DutyStatus, string> = {
  ok: "Yolunda",
  soon: "Yaklaşıyor",
  late: "Gecikmede",
  critical: "Kritik",
  none: "Beklenen yok",
}
