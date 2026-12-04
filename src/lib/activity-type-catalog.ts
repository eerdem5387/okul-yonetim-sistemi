/**
 * Faaliyet türü kataloğu — "Faaliyet Ekle" seçim ekranı için tüm alt türleri tek listede,
 * okunur adlar, gruplar ve arama ile sunar. Kaynak: activity-types-config.ts
 */

import {
  ACTIVITY_MAIN_TYPES,
  GUNCEL_MUFREDAT_YILI,
  MAIN_TYPE_LABELS,
  SUBTYPES_BY_MAIN_TYPE,
  hasCurrentYearCurriculum,
  type ActivityMainType,
  type SubtypeConfig,
} from "@/lib/activity-types-config"

export type ActivityTypeGroup = "yillik" | "egitim" | "etkinlik"

export interface ActivityTypeOption {
  key: string
  mainType: ActivityMainType
  subtypeId: string
  label: string
  mainLabel: string
  hint: string
  group: ActivityTypeGroup
  config: SubtypeConfig
}

export const ACTIVITY_TYPE_GROUP_LABELS: Record<ActivityTypeGroup, { title: string; description: string }> = {
  yillik: {
    title: `${GUNCEL_MUFREDAT_YILI.replace("-", "–")} Yıllık Programlar`,
    description: "Kulüp ve eğitim programları — 40 haftalık müfredat ve sertifika otomatik hazırlanır.",
  },
  egitim: {
    title: "Diğer Eğitim Programları",
    description: "Dil, fen, spor ve atölye eğitimleri.",
  },
  etkinlik: {
    title: "Etkinlik, Gezi, Yarışma ve Proje",
    description: "Tek seferlik veya dönemlik faaliyetler.",
  },
}

/** Genel alt tür adlarını ("Eğitim", "Etkinlik") ana türle birlikte okunur hale getirir. */
const DISPLAY_LABELS: Record<string, string> = {
  "GEZI/genel": "Gezi",
  "GORSEL_SANATLAR/egitim": "Görsel Sanatlar Eğitimi",
  "GORSEL_SANATLAR/etkinlik": "Görsel Sanatlar Etkinliği",
  "MUZIK/egitim": "Müzik Eğitimi",
  "MUZIK/etkinlik_konser": "Konser / Müzik Etkinliği",
  "MUZIK/etkinlik_eser_icra": "Eser İcrası",
  "GASTRONOMI/egitim": "Gastronomi Eğitimi",
  "GASTRONOMI/etkinlik": "Gastronomi Etkinliği",
  "SPOR/basketbol": "Basketbol Eğitimi",
  "SPOR/beden_egitimi": "Beden Eğitimi",
  "SPOR/hentbol": "Hentbol Eğitimi",
  "SPOR/voleybol": "Voleybol Eğitimi",
  "PROJE/klavye": "Proje",
  "TURNUVA/yarismalar": "Yarışma / Turnuva",
}

function hintFor(mainType: ActivityMainType, cfg: SubtypeConfig, group: ActivityTypeGroup): string {
  if (cfg.pickerHint) return cfg.pickerHint
  if (group === "yillik") return "40 haftalık müfredat · sertifika"
  if (cfg.certificateType === "TURNUVA_KATILIM") return "Katılım ve başarı belgesi"
  if (cfg.certificateType === "PROJE_KATILIM") return "Proje belgesi ve sertifika"
  if (cfg.formVariant === "gezi") return "Gezi katılım belgesi"
  if (cfg.requiresArtworkDescription) return "Öğrenci başına eser/çalışma kanıtı"
  if (cfg.requiresLanguageLevel) return "Puan ve dil seviyesiyle sertifika"
  if (cfg.requiresScore) return "Puanlı katılım sertifikası"
  if (cfg.mufredat?.length) return "Müfredatlı katılım sertifikası"
  return MAIN_TYPE_LABELS[mainType]
}

export function getActivityTypeOptions(): ActivityTypeOption[] {
  const out: ActivityTypeOption[] = []
  for (const mainType of ACTIVITY_MAIN_TYPES) {
    for (const cfg of SUBTYPES_BY_MAIN_TYPE[mainType] ?? []) {
      const key = `${mainType}/${cfg.id}`
      const group: ActivityTypeGroup = hasCurrentYearCurriculum(cfg)
        ? "yillik"
        : cfg.mufredat?.length && !cfg.requiresArtworkDescription && mainType !== "TURNUVA"
          ? "egitim"
          : "etkinlik"
      out.push({
        key,
        mainType,
        subtypeId: cfg.id,
        label: DISPLAY_LABELS[key] ?? cfg.label,
        mainLabel: MAIN_TYPE_LABELS[mainType],
        hint: "",
        group,
        config: cfg,
      })
    }
  }
  for (const o of out) o.hint = hintFor(o.mainType, o.config, o.group)
  return out.sort((a, b) => a.label.localeCompare(b.label, "tr"))
}

export function activityTypeHref(o: Pick<ActivityTypeOption, "mainType" | "subtypeId">, basePath = "/faaliyet-yonetimi/yeni") {
  return `${basePath.replace(/\/$/, "")}/${o.mainType.toLowerCase()}/${o.subtypeId}`
}

/** Türkçe karakter ve büyük/küçük harf duyarsız arama anahtarı */
export function normalizeSearch(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
}

export function matchesActivityType(o: ActivityTypeOption, query: string): boolean {
  const q = normalizeSearch(query)
  if (!q) return true
  const hay = normalizeSearch(
    [o.label, o.mainLabel, o.config.label, o.config.programmeName ?? "", ...(o.config.keywords ?? [])].join(" ")
  )
  return q.split(/\s+/).every((part) => hay.includes(part))
}

const RECENT_KEY = "faaliyet_son_turler"

export function readRecentActivityTypes(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 4) : []
  } catch {
    return []
  }
}

export function rememberActivityType(key: string) {
  if (typeof window === "undefined") return
  const next = [key, ...readRecentActivityTypes().filter((k) => k !== key)].slice(0, 4)
  localStorage.setItem(RECENT_KEY, JSON.stringify(next))
}
