/**
 * Erken uyarı puanı (0–100): saf hesap. Her puan kalemi bir gerekçe yazar; panoda gerekçeler gösterilir.
 */

export type RiskInput = {
  /** Son 28 günde yoklama kayıtları */
  attendanceTotal: number
  absences: number
  /** Son 14 gün ve önceki 14 gün devamsızlık */
  absencesRecent14: number
  absencesPrev14: number
  /** Son iki yayınlanmış sınav (yeniden eskiye): net ve yüzdelik dilim (küçük daha iyi) */
  lastNets: Array<{ examName: string; net: number | null; percentile: number | null }>
  /** Son 28 günde teslim tarihi geçmiş ödevler */
  homeworkDue: number
  homeworkMissed: number
  /** Son 30 günde olumsuz görüş */
  negativeComments: number
}

export type RiskReason = { kind: "attendance" | "exam" | "homework" | "comment"; text: string; points: number }
export type RiskResult = { score: number; reasons: RiskReason[] }

export function computeRiskScore(i: RiskInput): RiskResult {
  const reasons: RiskReason[] = []

  if (i.attendanceTotal >= 10 && i.absences > 0) {
    const rate = i.absences / i.attendanceTotal
    const pts = Math.min(35, Math.round(rate * 200))
    if (pts >= 5) reasons.push({ kind: "attendance", points: pts, text: `Son 4 haftada derslerin %${Math.round(rate * 100)}'ine gelmedi (${i.absences} ders)` })
  }
  if (i.absencesRecent14 >= i.absencesPrev14 + 3) {
    reasons.push({ kind: "attendance", points: 10, text: `Devamsızlık artıyor (son 2 hafta ${i.absencesRecent14}, önceki ${i.absencesPrev14} ders)` })
  }

  const [last, prev] = i.lastNets
  if (last?.net != null && prev?.net != null && prev.net > 0) {
    const drop = (prev.net - last.net) / prev.net
    if (drop >= 0.2) reasons.push({ kind: "exam", points: 25, text: `Netinde belirgin düşüş: ${prev.net.toFixed(1)} → ${last.net.toFixed(1)} (${last.examName})` })
    else if (drop >= 0.1) reasons.push({ kind: "exam", points: 15, text: `Netinde düşüş: ${prev.net.toFixed(1)} → ${last.net.toFixed(1)} (${last.examName})` })
  }
  if (last?.percentile != null && last.percentile >= 80) {
    reasons.push({ kind: "exam", points: 10, text: `Son sınavda alt %20'de (${last.examName})` })
  }

  if (i.homeworkDue >= 3) {
    const rate = i.homeworkMissed / i.homeworkDue
    if (rate >= 0.5) reasons.push({ kind: "homework", points: 20, text: `Son 4 haftadaki ödevlerin ${i.homeworkMissed}/${i.homeworkDue}'ü yapılmadı` })
    else if (rate >= 0.25) reasons.push({ kind: "homework", points: 10, text: `Son 4 haftadaki ödevlerin ${i.homeworkMissed}/${i.homeworkDue}'ü yapılmadı` })
  }

  if (i.negativeComments >= 2) reasons.push({ kind: "comment", points: 20, text: `Son 30 günde ${i.negativeComments} olumsuz görüş` })
  else if (i.negativeComments === 1) reasons.push({ kind: "comment", points: 10, text: "Son 30 günde olumsuz görüş" })

  const score = Math.min(100, reasons.reduce((s, r) => s + r.points, 0))
  return { score, reasons: reasons.sort((a, b) => b.points - a.points) }
}

export function riskLevel(score: number): "high" | "medium" | "low" {
  if (score >= 50) return "high"
  if (score >= 25) return "medium"
  return "low"
}
