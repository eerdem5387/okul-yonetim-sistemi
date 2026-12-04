"use client"
import { notify } from "@/lib/notify"

import { useRef, useState } from "react"
import { Upload, X, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LANGUAGE_LEVELS } from "@/lib/activity-types-config"
import {
  assertFileMaxSize,
  CLIENT_MAX_PARTICIPATION_PHOTO_BYTES,
  CLIENT_MAX_PDF_BYTES,
  formatMaxSizeLabel,
  parseUploadResponse,
} from "@/lib/upload-client"

export interface ParticipantData {
  studentId: string
  studentName: string
  studentGrade: string
  studentTcNumber: string
  score: string
  languageLevel: string
  extraDocumentUrl: string
  artworkDescription: string
  participationPhotoUrl: string
  /** Turnuva başarı belgesi — derece metni (serbest) */
  tournamentPlacement: string
  /** Proje içerik belgesi — katılımcının rolü */
  projectRole: string
}

interface StudentRowProps {
  participant: ParticipantData
  index: number
  requiresScore: boolean
  requiresLanguageLevel: boolean
  requiresExtraDocument: boolean
  /** Zorunlu olmayan ek belge (PDF) */
  optionalExtraDocument?: boolean
  requiresArtworkDescription?: boolean
  requiresParticipationPhoto?: boolean
  artworkDescriptionLabel?: string
  artworkDescriptionPlaceholder?: string
  participationPhotoLabel?: string
  showTournamentPlacement?: boolean
  showParticipantProjectRole?: boolean
  /** requiresExtraDocument iken PDF alanı etiketi */
  extraDocumentFieldLabel?: string
  extraDocumentUploadType?: "extra_doc" | "sports_license_doc"
  extraDocumentMaxBytes?: number
  onChange: (updated: ParticipantData) => void
  onRemove: () => void
}

export function StudentRow({
  participant,
  index,
  requiresScore,
  requiresLanguageLevel,
  requiresExtraDocument,
  optionalExtraDocument,
  requiresArtworkDescription,
  requiresParticipationPhoto,
  artworkDescriptionLabel,
  artworkDescriptionPlaceholder,
  participationPhotoLabel,
  showTournamentPlacement,
  showParticipantProjectRole,
  extraDocumentFieldLabel,
  extraDocumentUploadType = "extra_doc",
  extraDocumentMaxBytes = CLIENT_MAX_PDF_BYTES,
  onChange,
  onRemove,
}: StudentRowProps) {
  const docRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const showParticipationPhoto =
    requiresParticipationPhoto ?? requiresArtworkDescription ?? false

  function set(field: keyof ParticipantData, value: string) {
    onChange({ ...participant, [field]: value })
  }

  function getHeaders(): Record<string, string> {
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
    const h: Record<string, string> = {}
    if (token) h["Authorization"] = `Bearer ${token}`
    return h
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const sizeErr = assertFileMaxSize(file, CLIENT_MAX_PARTICIPATION_PHOTO_BYTES, "Katılım fotoğrafı")
    if (sizeErr) {
      notify(sizeErr)
      return
    }
    setUploadingPhoto(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/activity-events/upload?type=participation_photo", {
        method: "POST",
        headers: getHeaders(),
        body: formData,
      })
      const parsed = await parseUploadResponse(res)
      if (parsed.ok && parsed.url) set("participationPhotoUrl", parsed.url)
      else notify(parsed.error || "Fotoğraf yüklenemedi")
    } finally {
      setUploadingPhoto(false)
      if (photoRef.current) photoRef.current.value = ""
    }
  }

  async function handleDocUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const sizeErr = assertFileMaxSize(file, extraDocumentMaxBytes, "Ek belge")
    if (sizeErr) {
      notify(sizeErr)
      return
    }
    setUploadingDoc(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch(`/api/activity-events/upload?type=${extraDocumentUploadType}`, {
        method: "POST",
        headers: getHeaders(),
        body: formData,
      })
      const parsed = await parseUploadResponse(res)
      if (parsed.ok && parsed.url) set("extraDocumentUrl", parsed.url)
      else notify(parsed.error || "Belge yüklenemedi")
    } finally {
      setUploadingDoc(false)
      if (docRef.current) docRef.current.value = ""
    }
  }

  const hasFields =
    requiresScore ||
    requiresLanguageLevel ||
    !!requiresArtworkDescription ||
    showParticipationPhoto ||
    !!showParticipantProjectRole ||
    !!showTournamentPlacement ||
    requiresExtraDocument ||
    !!optionalExtraDocument

  // Öğrenci başına alan yoksa (ör. kulüp programları) kompakt satır
  if (!hasFields) {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
            {index + 1}
          </span>
          <p className="truncate text-sm font-medium text-slate-900">{participant.studentName}</p>
          <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
            {participant.studentGrade}
          </span>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500"
          title="Katılımcıyı çıkar"
          aria-label={`${participant.studentName} katılımcısını çıkar`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      {/* Öğrenci Başlık */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
            {index + 1}
          </span>
          <div>
            <p className="font-semibold text-gray-900">{participant.studentName}</p>
            <p className="text-xs text-gray-400">{participant.studentGrade}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
          title="Katılımcıyı çıkar"
          aria-label={`${participant.studentName} katılımcısını çıkar`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Puan */}
        {requiresScore && (
          <div>
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              Puan (0–100) <span className="text-red-500">*</span>
            </p>
            <Input
              type="number"
              min={0}
              max={100}
              value={participant.score}
              onChange={(e) => set("score", e.target.value)}
              placeholder="örn: 85"
              className="h-10"
            />
          </div>
        )}

        {/* Dil Seviyesi */}
        {requiresLanguageLevel && (
          <div>
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              Dil Yeterlilik Seviyesi <span className="text-red-500">*</span>
            </p>
            <select
              value={participant.languageLevel}
              onChange={(e) => set("languageLevel", e.target.value)}
              className="w-full h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm"
            >
              <option value="">Seviye seçin</option>
              {LANGUAGE_LEVELS.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
        )}

        {/* Eser / yemek açıklaması (etkinlik türleri) */}
        {requiresArtworkDescription && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              {artworkDescriptionLabel ?? "Artwork Description"}{" "}
              <span className="text-red-500">*</span>
            </p>
            <Textarea
              value={participant.artworkDescription}
              onChange={(e) => set("artworkDescription", e.target.value)}
              placeholder={
                artworkDescriptionPlaceholder ??
                "Describe the artwork (medium, theme, technique...)"
              }
              rows={3}
              className="resize-y min-h-[72px]"
            />
          </div>
        )}

        {showParticipationPhoto && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              {participationPhotoLabel ?? "Participation Photo (visual evidence)"}{" "}
              <span className="text-red-500">*</span>
              <span className="text-gray-400 font-normal">
                {" "}
                (maks {formatMaxSizeLabel(CLIENT_MAX_PARTICIPATION_PHOTO_BYTES)} · JPEG, PNG, WEBP, GIF, HEIC)
              </span>
            </p>
            {participant.participationPhotoUrl ? (
              <div className="flex flex-wrap items-start gap-4 rounded-lg border border-gray-200 bg-gray-50 p-3">
                <img
                  src={participant.participationPhotoUrl}
                  alt={`${participant.studentName} — görsel kanıt`}
                  className="h-28 w-28 rounded-lg object-cover border border-gray-200"
                />
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => photoRef.current?.click()}
                    disabled={uploadingPhoto}
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                  >
                    Fotoğrafı değiştir
                  </button>
                  <button
                    type="button"
                    onClick={() => set("participationPhotoUrl", "")}
                    className="text-xs text-red-500 hover:text-red-700 font-medium text-left"
                  >
                    Kaldır
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                disabled={uploadingPhoto}
                className="flex h-24 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 text-xs text-gray-400 hover:border-indigo-300 hover:text-indigo-500 transition-colors"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Görsel kanıt yükle
                  </>
                )}
              </button>
            )}
            <input
              ref={photoRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp,image/gif,image/heic,image/heif"
              className="hidden"
              onChange={handlePhotoUpload}
            />
          </div>
        )}

        {/* Proje — katılımcı rolü */}
        {showParticipantProjectRole && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              Participant&apos;s Role <span className="text-red-500">*</span>
            </p>
            <Input
              value={participant.projectRole}
              onChange={(e) => set("projectRole", e.target.value)}
              placeholder="örn: Research lead, Presentation designer, Data analyst"
              className="h-10"
            />
          </div>
        )}

        {/* Turnuva derece / sıralama metni */}
        {showTournamentPlacement && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              Derece / sıralama (Tournament Achievement belgesi için)
              <span className="text-gray-400 font-normal ml-1">— isteğe bağlı; doldurulan öğrenciler için başarı PDF’i üretilir</span>
            </p>
            <Textarea
              value={participant.tournamentPlacement}
              onChange={(e) => set("tournamentPlacement", e.target.value)}
              placeholder='örn: "1st place", "Semi-finalist", "Gold medal — U14 category"'
              rows={2}
              className="resize-y min-h-[56px]"
            />
          </div>
        )}

        {/* Ek Belge */}
        {(requiresExtraDocument || optionalExtraDocument) && (
          <div>
            <p className="text-xs font-medium text-gray-600 mb-1.5">
              {extraDocumentFieldLabel ?? "Ek Belge (PDF)"}
              {requiresExtraDocument && <span className="text-red-500"> *</span>}
              {optionalExtraDocument && !requiresExtraDocument && (
                <span className="text-gray-400 font-normal"> (isteğe bağlı)</span>
              )}
              <span className="text-gray-400 font-normal">
                {" "}
                (maks {Math.round(extraDocumentMaxBytes / (1024 * 1024))} MB)
              </span>
            </p>
            {participant.extraDocumentUrl ? (
              <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                <span className="flex-1 truncate text-xs text-gray-600">
                  {participant.extraDocumentUrl.split("/").pop()}
                </span>
                <button onClick={() => set("extraDocumentUrl", "")} className="text-gray-400 hover:text-red-500">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => docRef.current?.click()}
                disabled={uploadingDoc}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 text-xs text-gray-400 hover:border-indigo-300 hover:text-indigo-500 transition-colors"
              >
                {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Upload className="h-4 w-4" /> PDF yükle</>}
              </button>
            )}
            <input ref={docRef} type="file" accept=".pdf" className="hidden" onChange={handleDocUpload} />
          </div>
        )}
      </div>
    </div>
  )
}
