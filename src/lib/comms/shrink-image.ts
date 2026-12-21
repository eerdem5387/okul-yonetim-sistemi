import { ATTACHMENT_LIMITS, ATTACHMENT_MIME, fileExt } from "./attachment-rules"

/** Bu boyutun altındaki fotoğraflara dokunulmaz */
const KEEP_BELOW = 1.5 * 1024 * 1024
const STEPS = [
  { side: 2400, quality: 0.85 },
  { side: 2000, quality: 0.75 },
  { side: 1600, quality: 0.65 },
]

function isImage(file: File) {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name)
}

async function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Büyük fotoğrafı yüklemeden önce küçültür (belge fotoğrafı okunur kalır). Diğer dosyalar aynen döner. */
export async function shrinkImage(file: File): Promise<File> {
  if (!isImage(file)) return file
  const supported = Boolean(ATTACHMENT_MIME[fileExt(file.name)])
  if (supported && file.size <= KEEP_BELOW) return file

  let img: HTMLImageElement
  try {
    img = await decode(file)
  } catch {
    if (supported) return file
    throw new Error(`“${file.name}” bu cihazda açılamadı. Fotoğrafı JPG veya PNG olarak kaydedip yeniden ekleyin.`)
  }

  let best: Blob | null = null
  for (const { side, quality } of STEPS) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const g = canvas.getContext("2d")
    if (!g) break
    g.fillStyle = "#fff"
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
    best = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality))
    if (best && best.size <= ATTACHMENT_LIMITS.fileBytes) break
  }
  if (!best || (supported && best.size >= file.size)) return file
  return new File([best], `${file.name.replace(/\.[^.]+$/, "") || "foto"}.jpg`, { type: "image/jpeg" })
}
