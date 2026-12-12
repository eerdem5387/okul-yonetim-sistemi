import { NextResponse } from "next/server"
import { getAppSetting } from "@/lib/settings/app-settings"

/**
 * Veli / herkese açık kulüp seçimi açık mı?
 *
 * Kulüpler dönem içinde işlerken veli (veya TC bilen biri) öğrenciyi kulüpten çıkarıp listeleri
 * bozmasın diye seçim varsayılan olarak kapalıdır. Kulüp Yönetimi düzenleme yetkisi olan personel
 * seçim döneminde açar. Personelin kulüp üyeliği işlemleri bu ayardan etkilenmez.
 */
export const CLUB_SELECTION_KEY = "club_selection"

export type ClubSelectionSettings = { parentSelectionOpen: boolean }

export const CLUB_SELECTION_DEFAULTS: ClubSelectionSettings = { parentSelectionOpen: false }

export const CLUB_SELECTION_CLOSED_MESSAGE =
  "Kulüp seçimi şu anda kapalı. Kulüp değişikliği için okul idaresiyle iletişime geçin."

export async function getClubSelectionSettings(): Promise<ClubSelectionSettings> {
  const s = await getAppSetting(CLUB_SELECTION_KEY, CLUB_SELECTION_DEFAULTS)
  return { parentSelectionOpen: s.parentSelectionOpen === true }
}

/** Seçim kapalıysa 403 yanıtı, açıksa null. */
export async function blockIfClubSelectionClosed(): Promise<NextResponse | null> {
  const { parentSelectionOpen } = await getClubSelectionSettings()
  if (parentSelectionOpen) return null
  return NextResponse.json({ error: CLUB_SELECTION_CLOSED_MESSAGE, selectionClosed: true }, { status: 403 })
}
