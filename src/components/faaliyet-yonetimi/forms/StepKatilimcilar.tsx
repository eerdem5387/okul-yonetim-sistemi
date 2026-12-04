"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Loader2, Plus, Search, Users, X } from "lucide-react"
import { StudentRow, type ParticipantData } from "./StudentRow"
import { LANGUAGE_LEVELS, type SubtypeConfig } from "@/lib/activity-types-config"
import { normalizeSearch } from "@/lib/activity-type-catalog"

interface StudentOption {
  id: string
  firstName: string
  lastName: string
  grade: string
  tcNumber: string
}

interface StepKatilimcilarProps {
  participants: ParticipantData[]
  subtypeConfig: SubtypeConfig
  /** Fonksiyonel güncelleme: yüklemeler sürerken yapılan değişiklikler kaybolmaz */
  onChange: (update: (prev: ParticipantData[]) => ParticipantData[]) => void
  /** Onay / imza sürecindeki faaliyetlerde katılımcı değişmez; sadece liste gösterilir */
  readOnly?: boolean
  showErrors?: boolean
}

function getAuthHeaders(): HeadersInit {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
  const h: HeadersInit = {}
  if (token) (h as Record<string, string>)["Authorization"] = `Bearer ${token}`
  return h
}

const MAX_VISIBLE = 150

function emptyParticipant(s: StudentOption): ParticipantData {
  return {
    studentId: s.id,
    studentName: `${s.firstName} ${s.lastName}`.trim(),
    studentGrade: s.grade,
    studentTcNumber: s.tcNumber,
    score: "",
    languageLevel: "",
    extraDocumentUrl: "",
    artworkDescription: "",
    participationPhotoUrl: "",
    tournamentPlacement: "",
    projectRole: "",
  }
}

/** "9-A" < "10-B": önce sayı, sonra şube */
function compareGrades(a: string, b: string) {
  const na = parseInt(a.replace(/\D/g, ""), 10)
  const nb = parseInt(b.replace(/\D/g, ""), 10)
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb
  return a.localeCompare(b, "tr")
}

export function StepKatilimcilar({
  participants,
  subtypeConfig: cfg,
  onChange,
  readOnly = false,
  showErrors = false,
}: StepKatilimcilarProps) {
  const [students, setStudents] = useState<StudentOption[]>([])
  const [loading, setLoading] = useState(!readOnly)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [grade, setGrade] = useState<string | null>(null)
  const [bulkScore, setBulkScore] = useState("")
  const [bulkLevel, setBulkLevel] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)

  // Öğrenci listesi bir kez yüklenir; arama ve sınıf filtresi istemcide anında çalışır.
  useEffect(() => {
    if (readOnly) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/activity-events/students?limit=5000`, { headers: getAuthHeaders() })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          throw new Error(j.error || "Öğrenci listesi yüklenemedi")
        }
        const data = await res.json()
        if (cancelled) return
        setStudents(Array.isArray(data) ? data : data.students ?? [])
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Öğrenci listesi yüklenemedi")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [readOnly])

  // Taslaktan geri yüklenen katılımcılarda TC kimlik no saklanmaz; listeden tamamlanır.
  useEffect(() => {
    if (students.length === 0) return
    const byId = new Map(students.map((s) => [s.id, s]))
    if (!participants.some((p) => !p.studentTcNumber && byId.get(p.studentId)?.tcNumber)) return
    onChange((prev) =>
      prev.map((p) =>
        p.studentTcNumber ? p : { ...p, studentTcNumber: byId.get(p.studentId)?.tcNumber ?? "" }
      )
    )
  }, [students, participants, onChange])

  const index = useMemo(
    () =>
      students.map((s) => ({
        s,
        key: normalizeSearch(`${s.firstName} ${s.lastName} ${s.grade} ${s.tcNumber}`),
      })),
    [students]
  )
  const grades = useMemo(
    () => [...new Set(students.map((s) => s.grade).filter(Boolean))].sort(compareGrades),
    [students]
  )
  const selectedIds = useMemo(() => new Set(participants.map((p) => p.studentId)), [participants])

  const matches = useMemo(() => {
    const parts = normalizeSearch(query).split(/\s+/).filter(Boolean)
    return index
      .filter(({ s, key }) => (!grade || s.grade === grade) && parts.every((p) => key.includes(p)))
      .map(({ s }) => s)
  }, [index, query, grade])
  const available = useMemo(() => matches.filter((s) => !selectedIds.has(s.id)), [matches, selectedIds])
  const filtering = !!grade || query.trim().length > 0

  function add(list: StudentOption[]) {
    if (list.length === 0) return
    onChange((prev) => {
      const have = new Set(prev.map((p) => p.studentId))
      return [...prev, ...list.filter((s) => !have.has(s.id)).map(emptyParticipant)]
    })
  }

  function removeAll() {
    if (participants.length > 3 && !window.confirm(`${participants.length} katılımcının tamamı kaldırılsın mı?`)) return
    onChange(() => [])
  }

  function applyToAll(patch: Partial<ParticipantData>) {
    onChange((prev) => prev.map((p) => ({ ...p, ...patch })))
  }

  if (readOnly) {
    return (
      <div className="space-y-3">
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Katılımcılar onay veya imza sürecinde olduğu için bu liste değiştirilemez. Faaliyet bilgilerini
          güncelleyebilirsiniz.
        </p>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {participants.map((p) => (
            <li key={p.studentId} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="font-medium text-slate-800">{p.studentName}</span>
              <span className="text-slate-500">{p.studentGrade}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  const hasBulkFields = cfg.requiresScore || cfg.requiresLanguageLevel

  return (
    <div className="space-y-5">
      {/* Öğrenci seçici */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim() && available.length > 0) {
                e.preventDefault()
                add([available[0]])
                setQuery("")
              }
              if (e.key === "Escape") setQuery("")
            }}
            placeholder="Öğrenci adı, sınıf veya TC ile ara — Enter ilk sonucu ekler"
            aria-label="Öğrenci ara"
            className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("")
                searchRef.current?.focus()
              }}
              aria-label="Aramayı temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {grades.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Sınıfa göre filtrele">
            <GradeChip active={!grade} onClick={() => setGrade(null)}>
              Tümü
            </GradeChip>
            {grades.map((g) => (
              <GradeChip key={g} active={grade === g} onClick={() => setGrade(grade === g ? null : g)}>
                {g}
              </GradeChip>
            ))}
          </div>
        )}

        {loadError && <p className="mt-3 text-sm text-rose-600">{loadError}</p>}

        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {filtering && available.length > 1 && (
            <button
              type="button"
              onClick={() => add(available)}
              className="flex w-full items-center gap-2 border-b border-slate-100 bg-indigo-50/60 px-4 py-2.5 text-left text-sm font-medium text-indigo-700 hover:bg-indigo-50"
            >
              <Plus className="h-4 w-4" />
              {grade && !query.trim() ? `${grade} sınıfının tamamını ekle` : "Listelenenlerin tümünü ekle"} (
              {available.length})
            </button>
          )}
          <div className="max-h-64 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 px-4 py-6 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Öğrenciler yükleniyor…
              </div>
            ) : !filtering ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">
                Aramaya başlayın veya bir sınıf seçin.
              </p>
            ) : matches.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-slate-500">
                {grade ? `${grade} sınıfında eşleşen öğrenci yok.` : "Eşleşen öğrenci yok."}
                {grade && query.trim() && (
                  <button
                    type="button"
                    onClick={() => setGrade(null)}
                    className="ml-1.5 font-medium text-indigo-600 hover:underline"
                  >
                    Tüm sınıflarda ara
                  </button>
                )}
              </div>
            ) : (
              <ul>
                {matches.slice(0, MAX_VISIBLE).map((s) => {
                  const added = selectedIds.has(s.id)
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        disabled={added}
                        onClick={() => add([s])}
                        className="flex w-full items-center gap-3 border-b border-slate-50 px-4 py-2 text-left text-sm last:border-0 hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-white"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className={added ? "text-slate-400" : "font-medium text-slate-800"}>
                            {s.firstName} {s.lastName}
                          </span>
                          <span className="ml-2 text-xs text-slate-400">{s.grade}</span>
                        </span>
                        {added ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                            <Check className="h-3.5 w-3.5" /> Eklendi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                            <Plus className="h-3.5 w-3.5" /> Ekle
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
                {matches.length > MAX_VISIBLE && (
                  <li className="px-4 py-2 text-center text-xs text-slate-400">
                    İlk {MAX_VISIBLE} sonuç gösteriliyor — aramayı daraltın.
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Seçilenler */}
      {participants.length === 0 ? (
        <div
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center ${
            showErrors ? "border-rose-300 bg-rose-50/40" : "border-slate-200"
          }`}
        >
          <Users className={`mb-2 h-8 w-8 ${showErrors ? "text-rose-300" : "text-slate-300"}`} />
          <p className={`text-sm ${showErrors ? "text-rose-700" : "text-slate-500"}`}>Henüz katılımcı eklenmedi</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Seçilenler <span className="font-normal text-slate-500">({participants.length})</span>
            </h3>
            <button
              type="button"
              onClick={removeAll}
              className="ml-auto text-xs font-medium text-slate-500 hover:text-rose-600"
            >
              Tümünü kaldır
            </button>
          </div>

          {hasBulkFields && participants.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="text-xs font-medium text-slate-500">Hepsine aynı değeri ver:</span>
              {cfg.requiresScore && (
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={bulkScore}
                    onChange={(e) => setBulkScore(e.target.value)}
                    placeholder="Puan"
                    aria-label="Tüm öğrencilere uygulanacak puan"
                    className="h-8 w-20 rounded-md border border-slate-200 bg-white px-2 py-0 text-sm outline-none focus:border-indigo-400"
                  />
                  <button
                    type="button"
                    disabled={!bulkScore.trim()}
                    onClick={() => applyToAll({ score: bulkScore.trim() })}
                    className="h-8 rounded-md bg-white px-2.5 text-xs font-medium text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50 disabled:opacity-40"
                  >
                    Uygula
                  </button>
                </span>
              )}
              {cfg.requiresLanguageLevel && (
                <span className="inline-flex items-center gap-1.5">
                  <select
                    value={bulkLevel}
                    onChange={(e) => setBulkLevel(e.target.value)}
                    aria-label="Tüm öğrencilere uygulanacak dil seviyesi"
                    className="h-8 min-w-[5.5rem] rounded-md border border-slate-200 bg-white py-0 pl-2 pr-7 text-sm leading-none outline-none focus:border-indigo-400"
                  >
                    <option value="">Seviye</option>
                    {LANGUAGE_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkLevel}
                    onClick={() => applyToAll({ languageLevel: bulkLevel })}
                    className="h-8 rounded-md bg-white px-2.5 text-xs font-medium text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50 disabled:opacity-40"
                  >
                    Uygula
                  </button>
                </span>
              )}
            </div>
          )}

          <div className="space-y-2">
            {participants.map((p, i) => (
              <StudentRow
                key={p.studentId}
                participant={p}
                index={i}
                requiresScore={cfg.requiresScore}
                requiresLanguageLevel={cfg.requiresLanguageLevel}
                requiresExtraDocument={cfg.requiresExtraDocument}
                optionalExtraDocument={cfg.optionalExtraDocument}
                requiresArtworkDescription={cfg.requiresArtworkDescription}
                requiresParticipationPhoto={cfg.requiresParticipationPhoto}
                artworkDescriptionLabel={cfg.artworkDescriptionLabel}
                artworkDescriptionPlaceholder={cfg.artworkDescriptionPlaceholder}
                participationPhotoLabel={cfg.participationPhotoLabel}
                showTournamentPlacement={cfg.showTournamentPlacement}
                showParticipantProjectRole={cfg.showParticipantProjectRole}
                extraDocumentFieldLabel={cfg.extraDocumentFieldLabel}
                extraDocumentUploadType={cfg.extraDocumentUploadType}
                extraDocumentMaxBytes={cfg.extraDocumentMaxBytes}
                onChange={(updated) =>
                  onChange((prev) => prev.map((x) => (x.studentId === updated.studentId ? updated : x)))
                }
                onRemove={() => onChange((prev) => prev.filter((x) => x.studentId !== p.studentId))}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function GradeChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
        active
          ? "bg-slate-900 text-white"
          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      {children}
    </button>
  )
}
