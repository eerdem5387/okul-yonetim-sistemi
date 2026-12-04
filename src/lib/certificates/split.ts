import { PDFDocument } from "pdf-lib"
import { zipSync } from "fflate"
import { countPagesPerStudent } from "./design"

const TR_MAP: Record<string, string> = { ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U" }

/** "Şule Öztürk" → "Sule-Ozturk" (dosya adı için) */
export function asciiFileSlug(s: string): string {
  return (
    s
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => TR_MAP[c] ?? c)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "ogrenci"
  )
}

/**
 * Tüm öğrencilerin sertifikalarını içeren tek PDF'i, HTML'deki `data-lc-student` işaretlerine göre
 * öğrenci başına ayrı PDF'lere böler ve ZIP olarak döndürür. Her dosyada yalnızca o öğrencinin
 * sayfaları bulunur. Sayfa sayısı beklenenle uyuşmazsa (bir sayfa taşmışsa) hata fırlatılır;
 * yanlış öğrenciye ait sayfa içeren bir dosya asla üretilmez.
 */
export async function splitCertificatesToZip(
  html: string,
  pdfBytes: Uint8Array,
  studentNames: string[],
  fileSuffix = "sertifika"
): Promise<Uint8Array> {
  const counts = countPagesPerStudent(html)
  if (counts.length !== studentNames.length || counts.some((c) => c < 1)) {
    throw new Error(`Sertifika sayfaları öğrencilere eşlenemedi (beklenen ${studentNames.length}, bulunan ${counts.length})`)
  }
  const source = await PDFDocument.load(pdfBytes)
  const expected = counts.reduce((a, c) => a + c, 0)
  if (source.getPageCount() !== expected) {
    throw new Error(`PDF sayfa sayısı beklenenden farklı (beklenen ${expected}, oluşan ${source.getPageCount()})`)
  }

  const files: Record<string, Uint8Array> = {}
  const used = new Set<string>()
  let cursor = 0
  for (let i = 0; i < counts.length; i++) {
    const doc = await PDFDocument.create()
    const indices = Array.from({ length: counts[i] }, (_, k) => cursor + k)
    cursor += counts[i]
    for (const page of await doc.copyPages(source, indices)) doc.addPage(page)
    doc.setTitle(`${studentNames[i]} — Certificate`)

    let name = `${asciiFileSlug(studentNames[i])}-${fileSuffix}`
    for (let n = 2; used.has(name); n++) name = `${asciiFileSlug(studentNames[i])}-${n}-${fileSuffix}`
    used.add(name)
    files[`${name}.pdf`] = await doc.save()
  }
  return zipSync(files, { level: 0 })
}
