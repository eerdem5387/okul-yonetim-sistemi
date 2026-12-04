"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, BookOpen, Check, CircleAlert, History, Loader2 } from "lucide-react"
import { StepDetay, type StepDetayData } from "./StepDetay"
import { StepKatilimcilar } from "./StepKatilimcilar"
import { PdfOnizlemeModal } from "./PdfOnizlemeModal"
import { MufredatOnizlemeModal } from "./MufredatOnizlemeModal"
import { getDetayEksikleri, getKatilimciEksikleri } from "./faaliyet-validation"
import type { ParticipantData } from "./StudentRow"
import {
  GUNCEL_MUFREDAT_YILI,
  MAIN_TYPE_LABELS,
  getSubtypeConfig,
  hasCurrentYearCurriculum,
  resolveSubtypeMufredat,
  type ActivityMainType,
  type SubtypeConfig,
} from "@/lib/activity-types-config"
import { getActivityTypeOptions } from "@/lib/activity-type-catalog"
import { describeProgrammeDuration } from "@/lib/certificates/duration"
import { MAIN_TYPE_ICONS, MAIN_TYPE_ICON_STYLES } from "@/components/faaliyet-ekle/FaaliyetEklePage"

interface FaaliyetFormProps {
  mainType: ActivityMainType
  subtypeId: string
  /** Doluysa mevcut activity_events kaydı düzenlenir (aynı form) */
  editEventId?: string
}

interface Teacher {
  id: string
  firstName: string
  lastName: string
}

function getAuthHeaders(): HeadersInit {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
  const h: HeadersInit = { "Content-Type": "application/json" }
  if (token) (h as Record<string, string>)["Authorization"] = `Bearer ${token}`
  return h
}

const INITIAL_DETAY: StepDetayData = {
  title: "",
  description: "",
  outcome: "",
  startDate: "",
  endDate: "",
  location: "",
  organizerName: "",
  durationHours: "",
  durationDays: "",
  durationMonths: "",
  durationYears: "",
  evidenceUrls: [],
  teacherId: "",
  geziTuru: "",
  geziProgrami: "",
  ulasimTuru: "",
  numberOfArtworks: "",
  vicePrincipalName: "",
  tournamentTotalParticipants: "",
  projectPurpose: "",
  projectAchievementLevel: "",
}

const SCHOOL_NAME = "Levent College"

function dateInputFromIso(iso: string): string {
  if (!iso) return ""
  return iso.split("T")[0] ?? ""
}

/** Yıllık programın açıklaması: müfredattaki ilk konulardan kısa bir özet (öğretmen düzenleyebilir). */
function describeProgramme(cfg: SubtypeConfig): string {
  const m = resolveSubtypeMufredat(cfg)
  const topics = [
    ...new Set(
      (m?.mufredat ?? [])
        .filter((r) => r.icerik.trim() && !/break|holiday|tatil/i.test(r.konu))
        .map((r) => r.konu.trim())
    ),
  ].slice(0, 5)
  const year = (m?.akademikYil ?? GUNCEL_MUFREDAT_YILI).replace("-", "–")
  const base = `${cfg.programmeName} annual programme of the ${year} academic year (40 weeks).`
  return topics.length > 0 ? `${base} Topics include: ${topics.join("; ")} and more.` : base
}

// --- Taslak (yalnızca yeni faaliyet) ---
const DRAFT_PREFIX = "faaliyet_taslak_v1:"
interface Draft {
  savedAt: string
  detay: StepDetayData
  participants: ParticipantData[]
}

function readDraft(key: string): Draft | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null")
    if (!raw || typeof raw !== "object" || !raw.detay || !Array.isArray(raw.participants)) return null
    return raw as Draft
  } catch {
    return null
  }
}

function formatRelative(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
}

export function FaaliyetForm({ mainType, subtypeId, editEventId }: FaaliyetFormProps) {
  const router = useRouter()
  const subtypeConfig = getSubtypeConfig(mainType, subtypeId)
  const typeOption = useMemo(
    () => getActivityTypeOptions().find((o) => o.mainType === mainType && o.subtypeId === subtypeId),
    [mainType, subtypeId]
  )
  const draftKey = `${DRAFT_PREFIX}${mainType}/${subtypeId}`

  const [detay, setDetay] = useState<StepDetayData>(INITIAL_DETAY)
  const [participants, setParticipants] = useState<ParticipantData[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [showMufredat, setShowMufredat] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [participantsLocked, setParticipantsLocked] = useState(false)
  const [editLoadError, setEditLoadError] = useState<string | null>(null)
  const [teachersLoadError, setTeachersLoadError] = useState<string | null>(null)
  const [descriptionAutoFilled, setDescriptionAutoFilled] = useState(false)
  const [pendingDraft, setPendingDraft] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const savedRef = useRef(false)
  const detaySectionRef = useRef<HTMLElement>(null)
  const katilimciSectionRef = useRef<HTMLElement>(null)

  const patchDetay = useCallback((patch: Partial<StepDetayData>) => {
    setDirty(true)
    setDetay((prev) => ({ ...prev, ...patch }))
  }, [])
  const updateParticipants = useCallback((update: (prev: ParticipantData[]) => ParticipantData[]) => {
    setDirty(true)
    setParticipants(update)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setEditLoadError(null)
      try {
        const cfg = getSubtypeConfig(mainType, subtypeId)
        const wantsYearRange = !editEventId && !!cfg && hasCurrentYearCurriculum(cfg)
        const [staffRes, yearsRes] = await Promise.all([
          fetch("/api/activity-events/teachers", { headers: getAuthHeaders() }),
          wantsYearRange
            ? fetch("/api/activity-events/academic-years", { headers: getAuthHeaders() }).catch(() => null)
            : Promise.resolve(null),
        ])
        if (!staffRes.ok) {
          const errBody = await staffRes.json().catch(() => ({}))
          throw new Error(errBody.error || "Öğretmen listesi yüklenemedi")
        }
        const staffData = await staffRes.json()
        if (cancelled) return
        const staffList: Teacher[] = Array.isArray(staffData) ? staffData : staffData?.teachers ?? []
        setTeachers(staffList.map((s) => ({ id: s.id, firstName: s.firstName, lastName: s.lastName })))
        setTeachersLoadError(null)

        const loggedInStaffId = localStorage.getItem("staff_id")
        const ownTeacherId =
          loggedInStaffId && staffList.some((s) => s.id === loggedInStaffId) ? loggedInStaffId : ""

        if (!editEventId) {
          // Yeni faaliyet: akıllı varsayılanlar (öğretmen hepsini değiştirebilir)
          const defaults: Partial<StepDetayData> = { teacherId: ownTeacherId }
          if (mainType !== "TURNUVA") defaults.organizerName = SCHOOL_NAME
          if (mainType !== "GEZI" && mainType !== "TURNUVA") defaults.location = SCHOOL_NAME
          if (cfg?.programmeName) {
            defaults.title = `${cfg.programmeName} Annual Programme ${GUNCEL_MUFREDAT_YILI.replace("-", "–")}`
            defaults.description = describeProgramme(cfg)
            defaults.durationMonths = "9"
          }
          if (yearsRes?.ok && cfg) {
            const years = await yearsRes.json().catch(() => null)
            const range = years?.activeRange as { startDate: string; endDate: string } | null | undefined
            if (range && resolveSubtypeMufredat(cfg, range.startDate)?.akademikYil === GUNCEL_MUFREDAT_YILI) {
              defaults.startDate = dateInputFromIso(range.startDate)
              defaults.endDate = dateInputFromIso(range.endDate)
            }
          }
          if (cancelled) return
          setDetay({ ...INITIAL_DETAY, ...defaults })
          setDescriptionAutoFilled(!!defaults.description)
          setPendingDraft(readDraft(draftKey))
          return
        }

        const evRes = await fetch(`/api/activity-events/${editEventId}`, { headers: getAuthHeaders() })
        if (!evRes.ok) {
          const j = await evRes.json().catch(() => ({}))
          throw new Error(j.error || "Faaliyet yüklenemedi")
        }
        const ev = await evRes.json()
        if (cancelled) return
        const locked = Array.isArray(ev.participants)
          ? ev.participants.some((p: { verificationStatus: string }) => p.verificationStatus !== "IMZA_SURECINDE")
          : false
        setParticipantsLocked(locked)
        const meta =
          ev.metadata && typeof ev.metadata === "object" && !Array.isArray(ev.metadata)
            ? (ev.metadata as Record<string, unknown>)
            : {}
        setDetay({
          ...INITIAL_DETAY,
          title: ev.title ?? "",
          description: ev.description ?? "",
          outcome: ev.outcome ?? "",
          startDate: dateInputFromIso(ev.startDate),
          endDate: dateInputFromIso(ev.endDate),
          location: ev.location ?? "",
          organizerName: ev.organizerName ?? "",
          durationHours: ev.durationHours != null ? String(ev.durationHours) : "",
          durationDays: ev.durationDays != null ? String(ev.durationDays) : "",
          durationMonths: ev.durationMonths != null ? String(ev.durationMonths) : "",
          durationYears: ev.durationYears != null ? String(ev.durationYears) : "",
          evidenceUrls: Array.isArray(ev.evidenceUrls) ? ev.evidenceUrls : [],
          teacherId: ev.teacher?.id ?? "",
          geziTuru: String(meta.geziTuru ?? ""),
          geziProgrami: String(meta.geziProgrami ?? ""),
          ulasimTuru: String(meta.ulasimTuru ?? ""),
          numberOfArtworks: meta.numberOfArtworks != null ? String(meta.numberOfArtworks) : "",
          vicePrincipalName: String(meta.vicePrincipalName ?? ""),
          tournamentTotalParticipants:
            meta.tournamentTotalParticipants != null ? String(meta.tournamentTotalParticipants) : "",
          projectPurpose: String(meta.projectPurpose ?? ""),
          projectAchievementLevel: String(meta.projectAchievementLevel ?? ""),
        })
        setParticipants(
          (ev.participants || []).map(
            (p: {
              studentId: string
              student: { firstName: string; lastName: string; grade: string; tcNumber?: string }
              score: number | null
              languageLevel: string | null
              extraDocumentUrl: string | null
              artworkDescription?: string | null
              participationPhotoUrl?: string | null
              tournamentPlacement?: string | null
              projectRole?: string | null
            }) => ({
              studentId: p.studentId,
              studentName: `${p.student.firstName} ${p.student.lastName}`.trim(),
              studentGrade: p.student.grade ?? "",
              studentTcNumber: p.student.tcNumber ?? "",
              score: p.score != null ? String(p.score) : "",
              languageLevel: p.languageLevel ?? "",
              extraDocumentUrl: p.extraDocumentUrl ?? "",
              artworkDescription: p.artworkDescription ?? "",
              participationPhotoUrl: p.participationPhotoUrl ?? "",
              tournamentPlacement: p.tournamentPlacement ?? "",
              projectRole: p.projectRole ?? "",
            })
          )
        )
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : "Yükleme hatası"
          if (msg.includes("Öğretmen")) setTeachersLoadError(msg)
          else setEditLoadError(msg)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editEventId, mainType, subtypeId, draftKey])

  // Taslağı otomatik kaydet (yeni faaliyet; eski taslak için karar bekleniyorsa üzerine yazılmaz).
  // TC kimlik numaraları taslağa yazılmaz; geri yüklenince öğrenci listesinden tamamlanır.
  useEffect(() => {
    if (editEventId || !dirty || pendingDraft || savedRef.current) return
    const t = setTimeout(() => {
      if (savedRef.current) return
      const draft: Draft = {
        savedAt: new Date().toISOString(),
        detay,
        participants: participants.map((p) => ({ ...p, studentTcNumber: "" })),
      }
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft))
      } catch {
        /* depolama dolu / kapalı: taslak sessizce atlanır */
      }
    }, 800)
    return () => clearTimeout(t)
  }, [detay, participants, dirty, pendingDraft, editEventId, draftKey])

  // Düzenlemede kaydedilmemiş değişiklik varken sayfadan çıkış uyarısı
  useEffect(() => {
    if (!editEventId || !dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (savedRef.current) return
      e.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [editEventId, dirty])

  function restoreDraft() {
    if (!pendingDraft) return
    setDetay({ ...INITIAL_DETAY, ...pendingDraft.detay })
    setParticipants(pendingDraft.participants)
    setDescriptionAutoFilled(false)
    setPendingDraft(null)
    setDirty(true)
  }

  function discardDraft() {
    localStorage.removeItem(draftKey)
    setPendingDraft(null)
  }

  function clearDraft() {
    savedRef.current = true
    try {
      localStorage.removeItem(draftKey)
    } catch {
      /* yoksay */
    }
  }

  const detayEksik = useMemo(
    () => (subtypeConfig ? getDetayEksikleri(detay, subtypeConfig) : []),
    [detay, subtypeConfig]
  )
  const katilimciEksik = useMemo(
    () => (subtypeConfig ? getKatilimciEksikleri(participants, subtypeConfig, participantsLocked) : []),
    [participants, subtypeConfig, participantsLocked]
  )
  const ready = detayEksik.length === 0 && katilimciEksik.length === 0
  const mufredat = useMemo(
    () => resolveSubtypeMufredat(subtypeConfig, detay.startDate || null),
    [subtypeConfig, detay.startDate]
  )

  const openPreview = useCallback(() => {
    if (detayEksik.length > 0 || katilimciEksik.length > 0) {
      setShowErrors(true)
      const target = detayEksik.length > 0 ? detaySectionRef.current : katilimciSectionRef.current
      target?.scrollIntoView({ behavior: "smooth", block: "start" })
      return
    }
    setShowPdfModal(true)
  }, [detayEksik.length, katilimciEksik.length])

  // ⌘/Ctrl + Enter: önizle ve kaydet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !showPdfModal && !loading) {
        e.preventDefault()
        openPreview()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openPreview, showPdfModal, loading])

  if (!subtypeConfig) {
    return (
      <div className="p-8 text-center text-red-500">
        <p>Bilinmeyen alt tür: {subtypeId}</p>
      </div>
    )
  }

  // Sertifikadaki süre — kaydedilmiş faaliyetin PDF'iyle aynı hesap
  function previewDuration() {
    return describeProgrammeDuration({
      mainType,
      subtype: subtypeId,
      startDate: detay.startDate,
      endDate: detay.endDate,
      durationHours: detay.durationHours,
      durationDays: detay.durationDays,
      durationMonths: detay.durationMonths,
      durationYears: detay.durationYears,
    })
  }

  // PDF önizleme verisi oluştur — tüm sertifika tipleri için ortak
  function buildCertData() {
    return { ...buildCertDataByType(), programmeDuration: previewDuration() }
  }

  function buildCertDataByType() {
    const selectedTeacher = teachers.find((t) => t.id === detay.teacherId)
    const teacherName = selectedTeacher
      ? `${selectedTeacher.firstName} ${selectedTeacher.lastName}`
      : detay.organizerName

    const base = {
      title: detay.title,
      educationDescription: detay.description,
      startDate: detay.startDate,
      endDate: detay.endDate,
      teacherName,
      organizerName: detay.organizerName,
      createdAt: new Date().toISOString(),
    }

    if (subtypeConfig!.certificateType === "PROJE_KATILIM") {
      return {
        projectTitle: detay.title,
        projectDescription: detay.description?.trim() || detay.title,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        achievementLevel: detay.projectAchievementLevel,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
          projectRole: p.projectRole,
        })),
      }
    }

    if (subtypeConfig!.certificateType === "TURNUVA_KATILIM") {
      return {
        tournamentTitle: detay.title,
        tournamentDescription: detay.description?.trim() || detay.title,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
        })),
      }
    }

    if (subtypeConfig!.certificateType === "GEZI_KATILIM") {
      return {
        title: detay.title,
        description: detay.description,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
        })),
      }
    }

    if (
      subtypeConfig!.certificateType === "MUZIK_EGITIM" ||
      subtypeConfig!.certificateType === "GASTRONOMI_EGITIM"
    ) {
      return {
        title: detay.title,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        organizerName: detay.organizerName,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
        })),
      }
    }

    if (subtypeConfig!.certificateType === "GORSEL_SANATLAR_EGITIM") {
      return {
        title: detay.title,
        description: detay.description,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        organizerName: detay.organizerName,
        createdAt: new Date().toISOString(),
        numberOfArtworks: parseInt(detay.numberOfArtworks) || 0,
        totalParticipants: participants.length,
        vicePrincipalName: detay.vicePrincipalName,
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
        })),
      }
    }

    if (
      subtypeConfig!.certificateType === "GORSEL_SANATLAR_ETKINLIK" ||
      subtypeConfig!.certificateType === "MUZIK_ESER_ICRA" ||
      subtypeConfig!.certificateType === "GASTRONOMI_ETKINLIK"
    ) {
      return {
        title: detay.title,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
          artworkDescription: p.artworkDescription,
          participationPhotoUrl: p.participationPhotoUrl,
        })),
      }
    }

    if (subtypeConfig!.certificateType === "DIL_EGITIMI_KATILIM") {
      return {
        ...base,
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
          score: parseInt(p.score) || 0,
          languageLevel: p.languageLevel || "A1",
        })),
      }
    }

    if (subtypeConfig!.certificateType === "KULUP_PROGRAMI") {
      return {
        programmeName: subtypeConfig!.programmeName ?? subtypeConfig!.label,
        title: detay.title,
        startDate: detay.startDate,
        endDate: detay.endDate,
        teacherName,
        organizerName: detay.organizerName,
        createdAt: new Date().toISOString(),
        participants: participants.map((p) => ({
          firstName: p.studentName.split(" ")[0] ?? "",
          lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
          tcNumber: p.studentTcNumber ?? "",
          grade: p.studentGrade,
        })),
      }
    }

    // INGILIZCE_FEN_SERTIFIKA, ROBOTIK, YAPAY_ZEKA ve diğerleri (sadece score)
    return {
      ...base,
      participants: participants.map((p) => ({
        firstName: p.studentName.split(" ")[0] ?? "",
        lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
        tcNumber: p.studentTcNumber ?? "",
        grade: p.studentGrade,
        score: parseInt(p.score) || 0,
      })),
    }
  }

  function buildTurnuvaAchievementCertData() {
    const selectedTeacher = teachers.find((t) => t.id === detay.teacherId)
    const teacherName = selectedTeacher
      ? `${selectedTeacher.firstName} ${selectedTeacher.lastName}`
      : detay.organizerName
    const total = parseInt(detay.tournamentTotalParticipants, 10) || 0
    const placed = participants.filter((p) => p.tournamentPlacement?.trim())
    return {
      tournamentTitle: detay.title,
      tournamentDescription: detay.description?.trim() || detay.title,
      totalParticipants: total,
      programmeDuration: previewDuration(),
      startDate: detay.startDate,
      endDate: detay.endDate,
      teacherName,
      createdAt: new Date().toISOString(),
      participants: placed.map((p) => ({
        firstName: p.studentName.split(" ")[0] ?? "",
        lastName: p.studentName.split(" ").slice(1).join(" ") ?? "",
        tcNumber: p.studentTcNumber ?? "",
        grade: p.studentGrade,
        placement: p.tournamentPlacement.trim(),
      })),
    }
  }

  function buildMetadataPayload(): Record<string, unknown> | null {
    const m: Record<string, unknown> = {}
    if (subtypeConfig!.formVariant === "gezi") {
      m.geziTuru = detay.geziTuru || null
      m.geziProgrami = detay.geziProgrami || null
      m.ulasimTuru = detay.ulasimTuru || null
    }
    if (subtypeConfig!.showNumberOfArtworks) {
      m.numberOfArtworks = detay.numberOfArtworks ? parseInt(detay.numberOfArtworks, 10) : null
      m.vicePrincipalName = detay.vicePrincipalName || null
    }
    if (subtypeConfig!.showTournamentTotalParticipants) {
      m.tournamentTotalParticipants = detay.tournamentTotalParticipants
        ? parseInt(detay.tournamentTotalParticipants, 10)
        : null
    }
    if (subtypeConfig!.showProjectPurpose) {
      m.projectPurpose = detay.projectPurpose?.trim() || null
      m.projectAchievementLevel = detay.projectAchievementLevel?.trim() || null
    }
    if (subtypeConfig!.showVicePrincipal && !subtypeConfig!.showNumberOfArtworks) {
      m.vicePrincipalName = detay.vicePrincipalName?.trim() || null
    }
    return Object.keys(m).length > 0 ? m : null
  }

  async function handleSave() {
    setSaving(true)
    try {
      const metadata = buildMetadataPayload()
      const participantPayload = participants.map((p) => ({
        studentId: p.studentId,
        score: p.score ? parseInt(p.score, 10) : null,
        languageLevel: p.languageLevel || null,
        extraDocumentUrl: p.extraDocumentUrl || null,
        artworkDescription: p.artworkDescription?.trim() || null,
        participationPhotoUrl: p.participationPhotoUrl?.trim() || null,
        tournamentPlacement: p.tournamentPlacement?.trim() || null,
        projectRole: p.projectRole?.trim() || null,
      }))

      if (editEventId) {
        const base: Record<string, unknown> = {
          title: detay.title,
          description: detay.description,
          outcome: detay.outcome,
          startDate: detay.startDate,
          endDate: detay.endDate,
          location: detay.location,
          organizerName: detay.organizerName,
          durationHours: detay.durationHours || null,
          durationDays: detay.durationDays || null,
          durationMonths: detay.durationMonths || null,
          durationYears: detay.durationYears || null,
          evidenceUrls: detay.evidenceUrls,
          teacherId: detay.teacherId,
          metadata,
        }
        if (!participantsLocked) {
          base.participants = participantPayload
        }
        const res = await fetch(`/api/activity-events/${editEventId}`, {
          method: "PUT",
          headers: getAuthHeaders(),
          body: JSON.stringify(base),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({} as { error?: string; detail?: string; code?: string }))
          const parts = [data.error, data.detail].filter(Boolean)
          throw new Error(parts.length ? parts.join("\n") : "Güncelleme başarısız")
        }
        savedRef.current = true
        setShowPdfModal(false)
        router.push(`/faaliyet-yonetimi/${editEventId}`)
        return
      }

      const body = {
        mainType,
        subtype: subtypeId,
        certificateType: subtypeConfig!.certificateType,
        title: detay.title,
        description: detay.description,
        outcome: detay.outcome,
        startDate: detay.startDate,
        endDate: detay.endDate,
        location: detay.location,
        organizerName: detay.organizerName,
        durationHours: detay.durationHours || null,
        durationDays: detay.durationDays || null,
        durationMonths: detay.durationMonths || null,
        durationYears: detay.durationYears || null,
        evidenceUrls: detay.evidenceUrls,
        teacherId: detay.teacherId,
        metadata,
        participants: participantPayload,
      }

      const res = await fetch("/api/activity-events", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({} as { error?: string; detail?: string }))
        const parts = [data.error, data.detail].filter(Boolean)
        throw new Error(parts.length ? parts.join("\n") : "Kayıt başarısız")
      }

      const created = await res.json()
      clearDraft()
      setShowPdfModal(false)
      router.push(`/faaliyet-yonetimi/${created.id}`)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Kayıt sırasında hata oluştu")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    )
  }

  if (editLoadError) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6">
        <p className="max-w-md text-center text-rose-600">{editLoadError}</p>
        <button
          type="button"
          className="mt-4 text-sm text-indigo-600 underline"
          onClick={() => router.push("/faaliyet-yonetimi")}
        >
          Faaliyet yönetimine dön
        </button>
      </div>
    )
  }

  const Icon = MAIN_TYPE_ICONS[mainType]
  const typeLabel = typeOption?.label ?? subtypeConfig.label
  const backHref = editEventId ? `/faaliyet-yonetimi/${editEventId}` : "/faaliyet-ekle"
  const primaryLabel = editEventId ? "Önizle ve güncelle" : "Önizle ve kaydet"
  const totalEksik = detayEksik.length + katilimciEksik.length

  return (
    <div className="min-h-screen bg-slate-50 pb-28 lg:pb-12">
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <Link
          href={backHref}
          className="-ml-1 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {editEventId ? "Faaliyete dön" : "Faaliyet türleri"}
        </Link>

        <header className="mt-4 flex flex-wrap items-start gap-4">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 ${MAIN_TYPE_ICON_STYLES[mainType]}`}
          >
            <Icon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {MAIN_TYPE_LABELS[mainType]} · {editEventId ? "Düzenleme" : "Yeni faaliyet"}
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">{typeLabel}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {mufredat && (
                <button
                  type="button"
                  onClick={() => setShowMufredat(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-100 hover:bg-indigo-100"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {mufredat.akademikYil ? `${mufredat.akademikYil.replace("-", "–")} müfredatı` : "Müfredat"} ·{" "}
                  {mufredat.mufredat.length} hafta · Görüntüle
                </button>
              )}
              {!editEventId && (
                <Link href="/faaliyet-ekle" className="text-xs font-medium text-slate-500 hover:text-indigo-600">
                  Türü değiştir
                </Link>
              )}
            </div>
          </div>
        </header>

        {pendingDraft && (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm">
            <History className="h-4 w-4 shrink-0 text-indigo-600" />
            <span className="min-w-0 flex-1 text-indigo-900">
              Kaydedilmemiş bir taslağınız var
              {pendingDraft.savedAt ? ` (${formatRelative(pendingDraft.savedAt)})` : ""}
              {pendingDraft.participants.length > 0 ? ` · ${pendingDraft.participants.length} katılımcı` : ""}.
            </span>
            <button
              type="button"
              onClick={restoreDraft}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Devam et
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              Taslağı sil
            </button>
          </div>
        )}

        {teachersLoadError && (
          <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {teachersLoadError}
          </div>
        )}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-6">
            <FormSection
              sectionRef={detaySectionRef}
              step={1}
              title="Faaliyet bilgileri"
              done={detayEksik.length === 0}
            >
              <StepDetay
                data={detay}
                onPatch={patchDetay}
                teachers={teachers}
                cfg={subtypeConfig}
                showErrors={showErrors}
                descriptionAutoFilled={descriptionAutoFilled}
                projectPreviewParticipants={participants.map((p) => ({
                  name: p.studentName,
                  tcNumber: p.studentTcNumber ?? "",
                  projectRole: p.projectRole ?? "",
                  grade: p.studentGrade,
                }))}
              />
            </FormSection>

            <FormSection
              sectionRef={katilimciSectionRef}
              step={2}
              title="Katılımcılar"
              subtitle={participants.length > 0 ? `${participants.length} öğrenci` : undefined}
              done={katilimciEksik.length === 0}
            >
              <StepKatilimcilar
                participants={participants}
                subtypeConfig={subtypeConfig}
                onChange={updateParticipants}
                readOnly={participantsLocked}
                showErrors={showErrors}
              />
            </FormSection>
          </div>

          {/* Özet — masaüstünde yapışkan */}
          <aside className="hidden lg:sticky lg:top-6 lg:block">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">Kontrol listesi</h2>
              <ul className="mt-3 space-y-3">
                <ChecklistItem label="Faaliyet bilgileri" missing={detayEksik} expanded={showErrors} />
                <ChecklistItem
                  label={`Katılımcılar${participants.length ? ` (${participants.length})` : ""}`}
                  missing={katilimciEksik}
                  expanded={showErrors}
                />
                {mufredat && (
                  <li className="flex items-start gap-2.5 text-sm">
                    <StatusDot done />
                    <span className="text-slate-700">
                      Müfredat otomatik eklenir{" "}
                      <button
                        type="button"
                        onClick={() => setShowMufredat(true)}
                        className="font-medium text-indigo-600 hover:underline"
                      >
                        Görüntüle
                      </button>
                    </span>
                  </li>
                )}
              </ul>
              <button
                type="button"
                onClick={openPreview}
                className={`mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold shadow-sm transition ${
                  ready
                    ? "bg-indigo-600 text-white hover:bg-indigo-700"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {primaryLabel}
              </button>
              <p className="mt-2 text-center text-xs text-slate-400">
                {ready
                  ? "Kaydetmeden önce belge önizlemesi açılır · ⌘/Ctrl+Enter"
                  : `${totalEksik} eksik — tıklayınca gösterilir`}
              </p>
              {!editEventId && dirty && !pendingDraft && (
                <p className="mt-3 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
                  Taslak bu cihazda otomatik saklanıyor.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Mobil alt çubuk */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-xs text-slate-500">
            {ready ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <Check className="h-3.5 w-3.5" /> Hazır · {participants.length} katılımcı
              </span>
            ) : (
              `${totalEksik} eksik alan`
            )}
          </p>
          <button
            type="button"
            onClick={openPreview}
            className={`h-11 rounded-xl px-5 text-sm font-semibold ${
              ready ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {primaryLabel}
          </button>
        </div>
      </div>

      {showMufredat && mufredat && (
        <MufredatOnizlemeModal
          baslik={mufredat.mufredatBaslik}
          akademikYil={mufredat.akademikYil}
          mufredat={mufredat.mufredat}
          onClose={() => setShowMufredat(false)}
        />
      )}

      {showPdfModal && (
        <PdfOnizlemeModal
          certificateType={subtypeConfig.certificateType}
          certData={buildCertData()}
          turnuvaAchievementPreview={
            subtypeConfig.certificateType === "TURNUVA_KATILIM"
              ? { certificateType: "TURNUVA_BASARI", certData: buildTurnuvaAchievementCertData() }
              : undefined
          }
          onClose={() => setShowPdfModal(false)}
          onConfirm={handleSave}
          saving={saving}
          confirmLabel={editEventId ? "Güncelle" : undefined}
        />
      )}
    </div>
  )
}

function FormSection({
  sectionRef,
  step,
  title,
  subtitle,
  done,
  children,
}: {
  sectionRef: React.RefObject<HTMLElement | null>
  step: number
  title: string
  subtitle?: string
  done: boolean
  children: React.ReactNode
}) {
  return (
    <section
      ref={sectionRef}
      className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <header className="mb-5 flex items-center gap-3">
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
            done ? "bg-emerald-500 text-white" : "bg-slate-900 text-white"
          }`}
        >
          {done ? <Check className="h-4 w-4" /> : step}
        </span>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <span className="text-sm text-slate-500">· {subtitle}</span>}
      </header>
      {children}
    </section>
  )
}

function StatusDot({ done }: { done: boolean }) {
  return done ? (
    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
      <Check className="h-3 w-3" />
    </span>
  ) : (
    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
  )
}

function ChecklistItem({ label, missing, expanded }: { label: string; missing: string[]; expanded: boolean }) {
  const done = missing.length === 0
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <StatusDot done={done} />
      <span className="min-w-0">
        <span className={done ? "text-slate-700" : "font-medium text-slate-900"}>{label}</span>
        {!done && (
          <span className={`mt-0.5 block text-xs ${expanded ? "text-rose-600" : "text-slate-500"}`}>
            {expanded || missing.length <= 2 ? missing.join(", ") : `${missing.length} eksik`}
          </span>
        )}
      </span>
    </li>
  )
}
