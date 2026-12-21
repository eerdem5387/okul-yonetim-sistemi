/** Ek kuralları (istemci ve sunucu ortak; mobildeki kopyası: mobil/src/features/comms/attachment-rules.ts) */
const MB = 1024 * 1024

export const ATTACHMENT_LIMITS = {
  /** Barındırma istek sınırı ~4,5 MB */
  fileBytes: 4 * MB,
  /** Ekler her alıcıya ayrı e-posta olarak gittiği için toplam da sınırlı */
  totalBytes: 8 * MB,
  count: 5,
} as const

export const ATTACHMENT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
}

export const ATTACHMENT_HINT = "PDF, fotoğraf, Excel, Word, PowerPoint · dosya başına en fazla 4 MB, toplam 8 MB, 5 dosya"

export function fileExt(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim())
  return m ? m[1].toLowerCase() : ""
}

export function formatFileSize(bytes: number): string {
  if (bytes >= MB) return `${(bytes / MB).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Fotoğraf dışındaki dosyalar sistemde küçültülemez; kullanıcıya ne yapacağı söylenir. */
export function attachmentProblem(name: string, size: number): string | null {
  if (!ATTACHMENT_MIME[fileExt(name)]) {
    return `“${name}” eklenemez. PDF, fotoğraf (JPG, PNG), Excel, Word, PowerPoint, CSV veya TXT seçin.`
  }
  if (size <= 0) return `“${name}” boş görünüyor.`
  if (size > ATTACHMENT_LIMITS.fileBytes) {
    return `“${name}” ${formatFileSize(size)}. Bir dosya en fazla 4 MB olabilir; dosyayı küçültüp veya bölüp yeniden deneyin.`
  }
  return null
}

/** Listeye yeni dosya eklenince sınır aşılıyor mu? */
export function attachmentTotalProblem(existing: Array<{ size: number }>, size: number): string | null {
  if (existing.length >= ATTACHMENT_LIMITS.count) return `Bir iletiye en fazla ${ATTACHMENT_LIMITS.count} dosya eklenebilir.`
  if (existing.reduce((t, f) => t + f.size, size) > ATTACHMENT_LIMITS.totalBytes) {
    return "Eklerin toplamı en fazla 8 MB olabilir. Bir dosyayı kaldırın veya küçültün."
  }
  return null
}
