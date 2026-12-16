/** Detaylı rapor tablosunu (okul × sınıf) seçilen tarih aralığı için Excel olarak indirir. Tarayıcıda üretilir. */

export type ExcelBasvuru = { okul: string; ogrenciSinifi: string; createdAt: string }

/** "Rize - Merkez - Kurtuluş İlkokulu" → { ilce: "Merkez", ad: "Kurtuluş İlkokulu" } */
export function okulParcala(okul: string): { ilce: string; ad: string } {
  const p = (okul || "").split(" - ")
  if (p.length >= 3) return { ilce: p[1], ad: p.slice(2).join(" - ") }
  return { ilce: "Diğer", ad: okul || "Belirtilmedi" }
}

/** Başvuru anının Türkiye saatine göre gün anahtarı (YYYY-MM-DD) */
export const gunAnahtari = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10)

export const bugunAnahtari = () => gunAnahtari(new Date().toISOString())

const trTarih = (k: string) => {
  const [y, m, d] = k.split("-")
  return `${d}.${m}.${y}`
}

/** Isı haritasıyla aynı mavi rampa (ARGB) */
const RAMPA = ["FFCCE3FD", "FF9DC8F7", "FF6AABF1", "FF338CED", "FF2370CD", "FF1757AC", "FF0E3D7E"]

function rampa(deger: number, enBuyuk: number) {
  const i = enBuyuk <= 1 ? 3 : Math.min(RAMPA.length - 1, Math.floor(((deger - 1) / (enBuyuk - 1)) * (RAMPA.length - 1) + 0.0001))
  return { bg: RAMPA[i], beyaz: i >= 3 }
}

export function araliktakiler<T extends ExcelBasvuru>(liste: T[], baslangic: string, bitis: string): T[] {
  return liste.filter((b) => {
    const g = gunAnahtari(b.createdAt)
    return g >= baslangic && g <= bitis
  })
}

export async function raporExceliIndir({
  basvurular,
  siniflar,
  donemEtiket,
  baslangic,
  bitis,
  filtreAciklama,
}: {
  basvurular: ExcelBasvuru[]
  siniflar: string[]
  donemEtiket: string
  baslangic: string
  bitis: string
  filtreAciklama: string
}) {
  const ExcelJS = (await import("exceljs")).default
  const liste = araliktakiler(basvurular, baslangic, bitis)

  // Okul × sınıf
  const okulMap = new Map<string, { ilce: string; ad: string; toplam: number; sinif: Record<string, number> }>()
  for (const b of liste) {
    const k = b.okul || "Belirtilmedi"
    let s = okulMap.get(k)
    if (!s) {
      s = { ...okulParcala(k), toplam: 0, sinif: {} }
      okulMap.set(k, s)
    }
    s.toplam++
    s.sinif[b.ogrenciSinifi] = (s.sinif[b.ogrenciSinifi] ?? 0) + 1
  }
  const okullar = [...okulMap.values()].sort((a, b) => b.toplam - a.toplam || a.ad.localeCompare(b.ad, "tr"))
  const enBuyuk = Math.max(1, ...okullar.flatMap((o) => siniflar.map((s) => o.sinif[s] ?? 0)))

  const wb = new ExcelJS.Workbook()
  wb.creator = "Levent Okul Yönetim"
  wb.created = new Date()

  const kenar = { style: "thin" as const, color: { argb: "FFD1D5DB" } }
  const kenarlik = { top: kenar, left: kenar, bottom: kenar, right: kenar }
  const baslikDolgu = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF1E3A8A" } }
  const toplamDolgu = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFE5E7EB" } }

  const ustBilgi = (ws: import("exceljs").Worksheet, baslik: string, sutunSayisi: number) => {
    ws.addRow([baslik]).font = { bold: true, size: 14 }
    ws.addRow([`${donemEtiket} dönemi · Başvuru tarihi: ${trTarih(baslangic)} – ${trTarih(bitis)}`]).font = { color: { argb: "FF4B5563" } }
    ws.addRow([`${filtreAciklama} · Toplam ${liste.length} başvuru · Oluşturulma: ${new Date().toLocaleString("tr-TR")}`]).font = {
      color: { argb: "FF6B7280" },
      size: 9,
    }
    for (let r = 1; r <= 3; r++) ws.mergeCells(r, 1, r, sutunSayisi)
    ws.addRow([])
  }
  const basliklariBicimle = (row: import("exceljs").Row) => {
    row.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } }
      c.fill = baslikDolgu
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
      c.border = kenarlik
    })
    row.height = 22
  }

  // 1) Okul × Sınıf tablosu
  const ws = wb.addWorksheet("Okul × Sınıf", { views: [{ state: "frozen", xSplit: 2, ySplit: 5 }] })
  const sutunSayisi = 2 + siniflar.length + 1
  ustBilgi(ws, "Okullara göre sınıf bazında bursluluk başvuruları", sutunSayisi)
  basliklariBicimle(ws.addRow(["Okul", "İlçe", ...siniflar, "Toplam"]))
  ws.getColumn(1).width = 44
  ws.getColumn(2).width = 16
  siniflar.forEach((_, i) => (ws.getColumn(3 + i).width = 10))
  ws.getColumn(sutunSayisi).width = 10

  for (const o of okullar) {
    const row = ws.addRow([o.ad, o.ilce, ...siniflar.map((s) => o.sinif[s] ?? 0), o.toplam])
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.border = kenarlik
      if (col >= 3) c.alignment = { horizontal: "center" }
      if (col >= 3 && col < sutunSayisi) {
        const n = Number(c.value) || 0
        if (n) {
          const r = rampa(n, enBuyuk)
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r.bg } }
          c.font = { bold: true, color: { argb: r.beyaz ? "FFFFFFFF" : "FF0E3D7E" } }
        } else {
          c.value = null
        }
      }
      if (col === sutunSayisi) c.font = { bold: true }
    })
  }
  const toplamSatir = ws.addRow([
    "Toplam",
    "",
    ...siniflar.map((s) => liste.filter((b) => b.ogrenciSinifi === s).length),
    liste.length,
  ])
  toplamSatir.eachCell({ includeEmpty: true }, (c, col) => {
    c.font = { bold: true }
    c.fill = toplamDolgu
    c.border = kenarlik
    if (col >= 3) c.alignment = { horizontal: "center" }
  })
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + okullar.length, column: sutunSayisi } }

  // 2) Sınıf özeti
  const ws2 = wb.addWorksheet("Sınıf Özeti")
  ustBilgi(ws2, "Sınıf düzeyine göre başvurular", 3)
  basliklariBicimle(ws2.addRow(["Sınıf", "Başvuru", "Oran"]))
  for (const s of siniflar) {
    const n = liste.filter((b) => b.ogrenciSinifi === s).length
    const row = ws2.addRow([s, n, liste.length ? n / liste.length : 0])
    row.getCell(3).numFmt = "0.0%"
    row.eachCell((c) => (c.border = kenarlik))
  }
  ws2.columns.forEach((c, i) => (c.width = i === 0 ? 16 : 12))

  // 3) İlçe özeti
  const ws3 = wb.addWorksheet("İlçe Özeti")
  ustBilgi(ws3, "İlçelere göre başvurular", 4)
  basliklariBicimle(ws3.addRow(["İlçe", "Okul sayısı", "Başvuru", "Oran"]))
  const ilceMap = new Map<string, { okul: number; n: number }>()
  for (const o of okullar) {
    const v = ilceMap.get(o.ilce) ?? { okul: 0, n: 0 }
    v.okul++
    v.n += o.toplam
    ilceMap.set(o.ilce, v)
  }
  for (const [ilce, v] of [...ilceMap.entries()].sort((a, b) => b[1].n - a[1].n)) {
    const row = ws3.addRow([ilce, v.okul, v.n, liste.length ? v.n / liste.length : 0])
    row.getCell(4).numFmt = "0.0%"
    row.eachCell((c) => (c.border = kenarlik))
  }
  ws3.columns.forEach((c, i) => (c.width = i === 0 ? 20 : 12))

  // 4) Günlük başvuru
  const ws4 = wb.addWorksheet("Günlük")
  ustBilgi(ws4, "Günlere göre başvurular", 3)
  basliklariBicimle(ws4.addRow(["Tarih", "Başvuru", "Kümülatif"]))
  const gunMap = new Map<string, number>()
  for (const b of liste) gunMap.set(gunAnahtari(b.createdAt), (gunMap.get(gunAnahtari(b.createdAt)) ?? 0) + 1)
  let kum = 0
  for (let d = new Date(baslangic + "T00:00:00Z"); d <= new Date(bitis + "T00:00:00Z"); d = new Date(d.getTime() + 86400000)) {
    const k = d.toISOString().slice(0, 10)
    const n = gunMap.get(k) ?? 0
    kum += n
    ws4.addRow([trTarih(k), n, kum]).eachCell((c) => (c.border = kenarlik))
  }
  ws4.columns.forEach((c, i) => (c.width = i === 0 ? 14 : 12))

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `bursluluk-rapor_${baslangic}_${bitis}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return liste.length
}
