import type { SubtypeConfig } from "@/lib/activity-types-config"
import type { StepDetayData } from "./StepDetay"
import type { ParticipantData } from "./StudentRow"

/**
 * Faaliyet formunun eksik alanları — kullanıcıya gösterilen kısa Türkçe ifadeler.
 * Boş dizi: bölüm tamam. (Eskiden düğmeler sessizce devre dışı kalıyordu; şimdi neyin eksik olduğu listelenir.)
 */

const positiveInt = (v: string) => {
  const n = parseInt(v, 10)
  return v.trim() !== "" && !Number.isNaN(n) && n > 0
}

export function getDetayEksikleri(d: StepDetayData, cfg: SubtypeConfig): string[] {
  const isGezi = cfg.formVariant === "gezi"
  const out: string[] = []
  if (!d.title.trim()) out.push(cfg.activityTitleLabel ?? (isGezi ? "Gezi başlığı" : "Başlık"))
  if (!d.startDate) out.push("Başlangıç tarihi")
  if (!d.endDate) out.push("Bitiş tarihi")
  if (d.startDate && d.endDate && d.endDate < d.startDate) out.push("Bitiş tarihi başlangıçtan önce olamaz")
  if (!d.location.trim()) out.push("Konum")
  if (!d.organizerName.trim()) out.push("Organizatör / kurum")
  if (!d.description.trim()) out.push(cfg.descriptionFieldLabel ?? "Açıklama")
  if (!d.teacherId) out.push("Sorumlu öğretmen")
  if (isGezi && cfg.showGeziTuru && !d.geziTuru.trim()) out.push("Gezi türü")
  if (cfg.showVicePrincipal && !d.vicePrincipalName.trim()) out.push("Müdür yardımcısı")
  if (cfg.showTournamentTotalParticipants && !positiveInt(d.tournamentTotalParticipants)) {
    out.push("Toplam yarışmacı sayısı")
  }
  if (cfg.showProjectPurpose && !d.projectPurpose.trim()) out.push("Project purpose")
  if (cfg.showProjectAchievementLevel && !d.projectAchievementLevel.trim()) out.push("Achievement level")
  if (cfg.requireProjectOutcome && !d.outcome.trim()) out.push(cfg.outcomeFieldLabel ?? "Sonuç / kazanım")
  if (cfg.showNumberOfArtworks && !positiveInt(d.numberOfArtworks)) out.push("Eser sayısı")
  return out
}

export function getKatilimciEksikleri(
  participants: ParticipantData[],
  cfg: SubtypeConfig,
  readOnly = false
): string[] {
  if (participants.length === 0) return ["En az bir katılımcı"]
  if (readOnly) return []
  const out: string[] = []
  const count = (pred: (p: ParticipantData) => boolean) => participants.filter(pred).length
  const add = (n: number, what: string) => {
    if (n > 0) out.push(`${n} öğrencinin ${what}`)
  }
  if (cfg.requiresScore) add(count((p) => !p.score || Number.isNaN(Number(p.score))), "puanı")
  if (cfg.requiresLanguageLevel) add(count((p) => !p.languageLevel), "dil seviyesi")
  if (cfg.requiresArtworkDescription) add(count((p) => !p.artworkDescription?.trim()), "eser açıklaması")
  const needsPhoto = cfg.requiresParticipationPhoto ?? cfg.requiresArtworkDescription ?? false
  if (needsPhoto) add(count((p) => !p.participationPhotoUrl?.trim()), "fotoğrafı")
  if (cfg.requiresExtraDocument) add(count((p) => !p.extraDocumentUrl?.trim()), cfg.extraDocumentFieldLabel?.toLocaleLowerCase("tr") ?? "ek belgesi")
  if (cfg.showParticipantProjectRole) add(count((p) => !p.projectRole?.trim()), "proje rolü")
  return out
}
