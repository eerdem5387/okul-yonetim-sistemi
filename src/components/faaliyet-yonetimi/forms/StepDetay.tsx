"use client"
import { notify } from "@/lib/notify"

import { useRef, useState } from "react"
import { ChevronDown, ChevronUp, FileText, ImagePlus, Loader2, Video, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DURATION_OPTIONS, getPrincipalByGrade, type SubtypeConfig } from "@/lib/activity-types-config"
import {
  PROJE_DOCUMENT_STATEMENT,
  PROJE_PROGRAMME_DURATION_WEEKS,
} from "@/lib/mufredatlar/proje-icerik"
import {
  assertFileMaxSize,
  CLIENT_MAX_EVIDENCE_IMAGE_BYTES,
  CLIENT_MAX_EVIDENCE_VIDEO_BYTES,
  parseUploadResponse,
} from "@/lib/upload-client"

export interface StepDetayData {
  title: string
  description: string
  outcome: string
  startDate: string
  endDate: string
  location: string
  organizerName: string
  durationHours: string
  durationDays: string
  durationMonths: string
  durationYears: string
  evidenceUrls: string[]
  teacherId: string
  // Gezi'ye özgü ek alanlar
  geziTuru: string
  geziProgrami: string
  ulasimTuru: string
  // Görsel Sanatlar'a özgü ek alanlar
  numberOfArtworks: string
  vicePrincipalName: string
  /** Turnuva: toplam yarışmacı sayısı (başarı belgesi metni) */
  tournamentTotalParticipants: string
  /** Proje içerik belgesi — Project Purpose */
  projectPurpose: string
  /** Proje sertifikası — başarı düzeyi ifadesi (örn. Excellent, Proficient) */
  projectAchievementLevel: string
}

interface Teacher {
  id: string
  firstName: string
  lastName: string
}

interface StepDetayProps {
  data: StepDetayData
  /** Kısmi güncelleme; eşzamanlı yüklemelerde eski değerin üzerine yazılmasını önler */
  onPatch: (patch: Partial<StepDetayData>) => void
  teachers: Teacher[]
  cfg: SubtypeConfig
  /** Kaydetme denendi ve eksik var: zorunlu boş alanlar vurgulanır */
  showErrors: boolean
  /** Açıklama müfredattan otomatik dolduruldu (bilgilendirme notu) */
  descriptionAutoFilled?: boolean
  /** Proje belgesi önizlemesi için katılımcılar */
  projectPreviewParticipants?: { name: string; tcNumber: string; projectRole: string; grade: string }[]
}

const selectCls =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"

const GEZI_TURLERI = [
  "Müze",
  "Bilim Merkezi",
  "Doğa / Kamp",
  "Kültürel Mekân",
  "Fabrika / Atölye",
  "Spor Tesisi",
  "Yurt Dışı",
  "Diğer",
]
const ULASIM_TURLERI = ["Otobüs", "Tren", "Uçak", "Yürüyüş", "Diğer"]

type DurationField = "durationHours" | "durationDays" | "durationMonths" | "durationYears"
const DURATION_UNITS: { field: DurationField; label: string; options: number[] }[] = [
  { field: "durationHours", label: "Saat", options: DURATION_OPTIONS.hours },
  { field: "durationDays", label: "Gün", options: DURATION_OPTIONS.days },
  { field: "durationMonths", label: "Ay", options: DURATION_OPTIONS.months },
  { field: "durationYears", label: "Yıl", options: DURATION_OPTIONS.years },
]

function Field({
  label,
  required,
  hint,
  invalid,
  className = "",
  htmlFor,
  children,
}: {
  label: string
  required?: boolean
  hint?: React.ReactNode
  invalid?: boolean
  className?: string
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-1 text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-rose-500" aria-hidden>*</span>}
      </label>
      <div className={invalid ? "rounded-lg ring-2 ring-rose-300" : undefined}>{children}</div>
      {invalid ? (
        <p className="mt-1 text-xs text-rose-600">Bu alan zorunlu.</p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  )
}

export function StepDetay({
  data,
  onPatch,
  teachers,
  cfg,
  showErrors,
  descriptionAutoFilled,
  projectPreviewParticipants,
}: StepDetayProps) {
  const isGezi = cfg.formVariant === "gezi"
  const evidenceRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [projeDocAcik, setProjeDocAcik] = useState(false)
  const [extraOpen, setExtraOpen] = useState(() => !data.organizerName.trim())
  const [durationUnit, setDurationUnit] = useState<DurationField>(
    () => DURATION_UNITS.find((u) => data[u.field])?.field ?? (isGezi ? "durationDays" : "durationHours")
  )

  const missing = (v: string) => showErrors && !v.trim()
  const positiveMissing = (v: string) => showErrors && !(parseInt(v, 10) > 0)

  const titleLabel = isGezi ? "Gezi başlığı" : cfg.activityTitleLabel ?? "Başlık"
  const titlePlaceholder = isGezi
    ? "örn: Ankara Bilim Merkezi Gezisi"
    : cfg.activityTitlePlaceholder ?? `örn: ${cfg.label} — Bahar Dönemi`
  const descriptionLabel = cfg.descriptionFieldLabel ?? (isGezi ? "Gezi açıklaması" : "Açıklama")
  const descriptionPlaceholder =
    cfg.descriptionPlaceholder ??
    (isGezi
      ? "Gezinin amacını ve kapsamını kısaca açıklayın…"
      : "Faaliyetin içeriğini ve amacını birkaç cümleyle açıklayın…")
  const outcomeLabel = cfg.outcomeFieldLabel ?? (isGezi ? "Amaç / kazanım" : "Sonuç / kazanım")
  const outcomePlaceholder =
    cfg.outcomePlaceholder ??
    (isGezi ? "Bu geziden öğrencilerin ne kazanması bekleniyor?" : "Beklenen sonuç veya kazanım…")

  const selectedTeacher = teachers.find((t) => t.id === data.teacherId)
  const teacherPreviewName = selectedTeacher ? `${selectedTeacher.firstName} ${selectedTeacher.lastName}` : "—"
  const principalForPreview =
    projectPreviewParticipants && projectPreviewParticipants.length > 0
      ? getPrincipalByGrade(projectPreviewParticipants[0].grade)
      : "—"

  function formatPreviewDate(d: string): string {
    if (!d?.trim()) return "—"
    const date = new Date(d)
    return Number.isNaN(date.getTime())
      ? d
      : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
  }

  function setStartDate(v: string) {
    // Bitiş boşsa veya başlangıçtan önceyse başlangıçla eşitle (tek günlük faaliyetlerde ikinci giriş gerekmez)
    if (v && (!data.endDate || data.endDate < v)) onPatch({ startDate: v, endDate: v })
    else onPatch({ startDate: v })
  }

  async function uploadEvidence(files: FileList | File[]) {
    const list = Array.from(files)
    if (list.length === 0) return
    setUploading(true)
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
    const headers: Record<string, string> = {}
    if (token) headers["Authorization"] = `Bearer ${token}`
    try {
      const newUrls: string[] = []
      for (const f of list) {
        const isVideo = f.type.startsWith("video/")
        if (!isVideo && !f.type.startsWith("image/") && !/\.(heic|heif)$/i.test(f.name)) {
          notify(`${f.name}: yalnızca görsel veya video yüklenebilir`)
          continue
        }
        const sizeErr = assertFileMaxSize(
          f,
          isVideo ? CLIENT_MAX_EVIDENCE_VIDEO_BYTES : CLIENT_MAX_EVIDENCE_IMAGE_BYTES,
          isVideo ? "Video kanıtı" : "Görsel kanıt"
        )
        if (sizeErr) {
          notify(sizeErr)
          continue
        }
        const formData = new FormData()
        formData.append("file", f)
        const res = await fetch("/api/activity-events/upload?type=evidence", {
          method: "POST",
          headers,
          body: formData,
        })
        const parsed = await parseUploadResponse(res)
        if (parsed.ok && parsed.url) newUrls.push(parsed.url)
        else notify(parsed.error || "Yükleme başarısız")
      }
      if (newUrls.length > 0) onPatch({ evidenceUrls: [...data.evidenceUrls, ...newUrls] })
    } finally {
      setUploading(false)
      if (evidenceRef.current) evidenceRef.current.value = ""
    }
  }

  // --- Süre: tek birim + değer; eski kayıtlarda birden çok birim doluysa dört alan gösterilir ---
  const filledUnits = DURATION_UNITS.filter((u) => data[u.field])
  const durationSummary =
    filledUnits.map((u) => `${data[u.field]} ${u.label.toLocaleLowerCase("tr")}`).join(" ") || null

  function renderDuration() {
    if (isGezi) {
      return (
        <select
          aria-label="Süre (gün)"
          value={data.durationDays}
          onChange={(e) => onPatch({ durationDays: e.target.value })}
          className={selectCls}
        >
          <option value="">Belirtilmedi</option>
          {DURATION_OPTIONS.days.map((d) => (
            <option key={d} value={d}>
              {d} gün
            </option>
          ))}
        </select>
      )
    }
    if (filledUnits.length > 1) {
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DURATION_UNITS.map((u) => (
            <select
              key={u.field}
              aria-label={`Süre (${u.label})`}
              value={data[u.field]}
              onChange={(e) => onPatch({ [u.field]: e.target.value })}
              className={selectCls}
            >
              <option value="">— {u.label}</option>
              {u.options.map((n) => (
                <option key={n} value={n}>
                  {n} {u.label}
                </option>
              ))}
            </select>
          ))}
        </div>
      )
    }
    const unit = DURATION_UNITS.find((u) => u.field === durationUnit) ?? DURATION_UNITS[0]
    return (
      <div className="flex gap-2">
        <select
          aria-label="Süre"
          value={data[unit.field]}
          onChange={(e) => onPatch({ [unit.field]: e.target.value })}
          className={selectCls}
        >
          <option value="">Belirtilmedi</option>
          {unit.options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <select
          aria-label="Süre birimi"
          value={unit.field}
          onChange={(e) => {
            const next = DURATION_UNITS.find((u) => u.field === e.target.value)!
            const current = data[unit.field]
            setDurationUnit(next.field)
            // Değeri yeni birime taşı (seçenek aralığındaysa)
            const keep = current && next.options.includes(Number(current)) ? current : ""
            onPatch({ [unit.field]: "", [next.field]: keep })
          }}
          className={`${selectCls} w-28 shrink-0`}
        >
          {DURATION_UNITS.map((u) => (
            <option key={u.field} value={u.field}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
    )
  }

  const extraForcedOpen = showErrors && !data.organizerName.trim()
  const extraIsOpen = extraOpen || extraForcedOpen
  const extraSummary = [
    data.organizerName.trim() || "Organizatör girilmedi",
    durationSummary,
    !cfg.requireProjectOutcome && data.outcome.trim() ? "Kazanım girildi" : null,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="space-y-6">
      {cfg.projectDocumentPreview && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setProjeDocAcik((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-amber-100/60 transition-colors"
          >
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-800" />
              <span className="text-sm font-semibold text-amber-950">
                Proje İçerik Belgesi Önizlemesi
              </span>
              <span className="rounded-full bg-amber-200/80 text-amber-900 text-xs px-2 py-0.5 font-medium">
                docx ile uyumlu
              </span>
            </div>
            {projeDocAcik ? (
              <ChevronUp className="h-4 w-4 text-amber-700" />
            ) : (
              <ChevronDown className="h-4 w-4 text-amber-700" />
            )}
          </button>

          {projeDocAcik && (
            <div className="border-t border-amber-200 bg-white px-4 py-4 text-xs text-slate-800 max-h-[520px] overflow-y-auto space-y-4 leading-relaxed">
              <div className="text-center space-y-1">
                <div className="font-bold tracking-wide text-amber-950 uppercase text-[11px]">
                  Levent College IB Programme
                </div>
                <div className="font-semibold text-amber-900">Project Document</div>
              </div>

              <dl className="grid gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Programme Name
                  </dt>
                  <dd>IB Diploma Programme / Career-related Programme</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Programme Duration
                  </dt>
                  <dd>{PROJE_PROGRAMME_DURATION_WEEKS} weeks</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Project Period
                  </dt>
                  <dd>
                    {formatPreviewDate(data.startDate)} — {formatPreviewDate(data.endDate)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Project Title
                  </dt>
                  <dd className="font-medium">{data.title.trim() || "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Requested By / Organizing Body
                  </dt>
                  <dd>{data.organizerName.trim() || "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Project Leader (Teacher)
                  </dt>
                  <dd>{teacherPreviewName}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Principal
                  </dt>
                  <dd>{principalForPreview}</dd>
                </div>
                {cfg.showVicePrincipal && (
                  <div className="sm:col-span-2">
                    <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                      Vice Principal
                    </dt>
                    <dd>{data.vicePrincipalName.trim() || "—"}</dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Project Purpose
                  </dt>
                  <dd className="whitespace-pre-wrap">{data.projectPurpose.trim() || "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    Project Description
                  </dt>
                  <dd className="whitespace-pre-wrap">{data.description.trim() || "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide">
                    {cfg.outcomeFieldLabel ?? "Expected Outcomes"}
                  </dt>
                  <dd className="whitespace-pre-wrap">{data.outcome.trim() || "—"}</dd>
                </div>
              </dl>

              <div>
                <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wide mb-2">
                  Participants
                </p>
                {projectPreviewParticipants && projectPreviewParticipants.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-amber-100">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-amber-50 text-[10px] uppercase text-amber-950">
                          <th className="px-2 py-2 font-semibold">Name &amp; Surname</th>
                          <th className="px-2 py-2 font-semibold">TR ID</th>
                          <th className="px-2 py-2 font-semibold">Role</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projectPreviewParticipants.map((row, i) => (
                          <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-amber-50/30"}>
                            <td className="px-2 py-2 border-t border-amber-100">{row.name || "—"}</td>
                            <td className="px-2 py-2 border-t border-amber-100 font-mono text-[11px]">
                              {row.tcNumber || "—"}
                            </td>
                            <td className="px-2 py-2 border-t border-amber-100">
                              {row.projectRole?.trim() || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400 italic py-2">
                    Katılımcılar bölümünde öğrenci ekledikçe tablo burada güncellenir.
                  </p>
                )}
              </div>

              <div className="rounded-lg bg-amber-50/80 border border-amber-100 p-3 text-[11px] text-slate-700">
                <p className="font-semibold text-amber-900 mb-1">Project Document Statement</p>
                <p>{PROJE_DOCUMENT_STATEMENT}</p>
              </div>

              <div className="flex flex-wrap gap-8 pt-2 border-t border-dashed border-amber-200 text-[10px] text-slate-500">
                <div>
                  <div className="h-px w-32 bg-slate-300 mb-1" />
                  Principal signature
                </div>
                <div>
                  <div className="h-px w-32 bg-slate-300 mb-1" />
                  Vice Principal signature
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={titleLabel}
          required
          invalid={missing(data.title)}
          className="sm:col-span-2"
          htmlFor="faaliyet-title"
        >
          <Input
            id="faaliyet-title"
            value={data.title}
            onChange={(e) => onPatch({ title: e.target.value })}
            placeholder={titlePlaceholder}
          />
        </Field>

        <Field label="Başlangıç" required invalid={missing(data.startDate)} htmlFor="faaliyet-start">
          <Input
            id="faaliyet-start"
            type="date"
            value={data.startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </Field>
        <Field
          label="Bitiş"
          required
          invalid={missing(data.endDate)}
          htmlFor="faaliyet-end"
          hint={data.startDate && data.endDate === data.startDate ? "Tek günlük faaliyet" : undefined}
        >
          <Input
            id="faaliyet-end"
            type="date"
            min={data.startDate || undefined}
            value={data.endDate}
            onChange={(e) => onPatch({ endDate: e.target.value })}
          />
        </Field>

        <Field
          label={isGezi ? "Gidilen yer" : "Konum"}
          required
          invalid={missing(data.location)}
          htmlFor="faaliyet-location"
        >
          <Input
            id="faaliyet-location"
            value={data.location}
            onChange={(e) => onPatch({ location: e.target.value })}
            placeholder={isGezi ? "örn: Ankara Bilim Merkezi" : "örn: Levent College"}
          />
        </Field>

        <Field label="Sorumlu öğretmen" required invalid={showErrors && !data.teacherId} htmlFor="faaliyet-teacher">
          <select
            id="faaliyet-teacher"
            value={data.teacherId}
            onChange={(e) => onPatch({ teacherId: e.target.value })}
            className={selectCls}
          >
            <option value="">Öğretmen seçin…</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.firstName} {t.lastName}
              </option>
            ))}
          </select>
        </Field>

        {cfg.showGeziTuru && (
          <Field label="Gezi türü" required invalid={missing(data.geziTuru)} htmlFor="faaliyet-gezi-turu">
            <select
              id="faaliyet-gezi-turu"
              value={data.geziTuru}
              onChange={(e) => onPatch({ geziTuru: e.target.value })}
              className={selectCls}
            >
              <option value="">Seçin…</option>
              {GEZI_TURLERI.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        )}

        {cfg.showUlasimTuru && (
          <Field label="Ulaşım" htmlFor="faaliyet-ulasim">
            <select
              id="faaliyet-ulasim"
              value={data.ulasimTuru}
              onChange={(e) => onPatch({ ulasimTuru: e.target.value })}
              className={selectCls}
            >
              <option value="">Belirtilmedi</option>
              {ULASIM_TURLERI.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        )}

        {cfg.showTournamentTotalParticipants && (
          <Field
            label="Turnuvadaki toplam yarışmacı"
            required
            invalid={positiveMissing(data.tournamentTotalParticipants)}
            hint="Başarı belgesindeki “… yarışmacı arasında” ifadesinde kullanılır."
            htmlFor="faaliyet-turnuva-toplam"
          >
            <Input
              id="faaliyet-turnuva-toplam"
              type="number"
              inputMode="numeric"
              min={1}
              value={data.tournamentTotalParticipants}
              onChange={(e) => onPatch({ tournamentTotalParticipants: e.target.value })}
              placeholder="örn: 24"
            />
          </Field>
        )}

        {cfg.showNumberOfArtworks && (
          <Field
            label="Eser sayısı"
            required
            invalid={positiveMissing(data.numberOfArtworks)}
            htmlFor="faaliyet-eser-sayisi"
          >
            <Input
              id="faaliyet-eser-sayisi"
              type="number"
              inputMode="numeric"
              min={1}
              value={data.numberOfArtworks}
              onChange={(e) => onPatch({ numberOfArtworks: e.target.value })}
              placeholder="örn: 40"
            />
          </Field>
        )}

        {cfg.showVicePrincipal && (
          <Field
            label="Müdür yardımcısı"
            required
            invalid={missing(data.vicePrincipalName)}
            htmlFor="faaliyet-mudur-yrd"
          >
            <Input
              id="faaliyet-mudur-yrd"
              value={data.vicePrincipalName}
              onChange={(e) => onPatch({ vicePrincipalName: e.target.value })}
              placeholder="Ad Soyad"
            />
          </Field>
        )}

        <Field
          label={descriptionLabel}
          required
          invalid={missing(data.description)}
          className="sm:col-span-2"
          htmlFor="faaliyet-description"
          hint={
            descriptionAutoFilled
              ? "Müfredattan otomatik dolduruldu — dilerseniz düzenleyin."
              : undefined
          }
        >
          <Textarea
            id="faaliyet-description"
            value={data.description}
            onChange={(e) => onPatch({ description: e.target.value })}
            placeholder={descriptionPlaceholder}
            rows={3}
          />
        </Field>

        {cfg.showProjectPurpose && (
          <Field
            label="Project purpose"
            required
            invalid={missing(data.projectPurpose)}
            className="sm:col-span-2"
            htmlFor="faaliyet-project-purpose"
          >
            <Textarea
              id="faaliyet-project-purpose"
              value={data.projectPurpose}
              onChange={(e) => onPatch({ projectPurpose: e.target.value })}
              placeholder="Why this project; alignment with IB aims and learner profile…"
              rows={3}
            />
          </Field>
        )}

        {cfg.requireProjectOutcome && (
          <Field
            label={outcomeLabel}
            required
            invalid={missing(data.outcome)}
            className="sm:col-span-2"
            htmlFor="faaliyet-outcome"
          >
            <Textarea
              id="faaliyet-outcome"
              value={data.outcome}
              onChange={(e) => onPatch({ outcome: e.target.value })}
              placeholder={outcomePlaceholder}
              rows={3}
            />
          </Field>
        )}

        {cfg.showProjectAchievementLevel && (
          <Field
            label="Achievement level"
            required
            invalid={missing(data.projectAchievementLevel)}
            className="sm:col-span-2"
            htmlFor="faaliyet-achievement"
            hint="Sertifikadaki “rated as ___” cümlesine yazılır (İngilizce kısa ifade)."
          >
            <Input
              id="faaliyet-achievement"
              value={data.projectAchievementLevel}
              onChange={(e) => onPatch({ projectAchievementLevel: e.target.value })}
              placeholder="örn: Excellent, Proficient, Standard Achieved"
            />
          </Field>
        )}

        {cfg.showGeziProgrami && (
          <Field label="Gezi programı" className="sm:col-span-2" htmlFor="faaliyet-gezi-programi">
            <Textarea
              id="faaliyet-gezi-programi"
              value={data.geziProgrami}
              onChange={(e) => onPatch({ geziProgrami: e.target.value })}
              placeholder={"09:00 — Okul çıkışı\n10:30 — Müze girişi\n16:00 — Dönüş"}
              rows={4}
              className="font-mono text-sm"
            />
          </Field>
        )}
      </div>

      {/* Ek ayrıntılar — çoğunlukla varsayılanla dolu; gerekmedikçe kapalı */}
      <div className="rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => setExtraOpen((v) => !v)}
          aria-expanded={extraIsOpen}
          className="flex w-full items-center gap-3 px-4 py-3 text-left"
        >
          <span className="flex-1">
            <span className="block text-sm font-medium text-slate-700">Ek ayrıntılar</span>
            {!extraIsOpen && <span className="block truncate text-xs text-slate-500">{extraSummary}</span>}
          </span>
          {extraIsOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {extraIsOpen && (
          <div className="grid gap-5 border-t border-slate-100 px-4 py-4 sm:grid-cols-2">
            <Field
              label="Organizatör / kurum"
              required
              invalid={missing(data.organizerName)}
              htmlFor="faaliyet-organizer"
            >
              <Input
                id="faaliyet-organizer"
                value={data.organizerName}
                onChange={(e) => onPatch({ organizerName: e.target.value })}
                placeholder="Faaliyeti düzenleyen kurum"
              />
            </Field>
            <Field label="Süre">{renderDuration()}</Field>
            {!cfg.requireProjectOutcome && (
              <Field label={outcomeLabel} className="sm:col-span-2" htmlFor="faaliyet-outcome">
                <Input
                  id="faaliyet-outcome"
                  value={data.outcome}
                  onChange={(e) => onPatch({ outcome: e.target.value })}
                  placeholder={outcomePlaceholder}
                />
              </Field>
            )}
          </div>
        )}
      </div>

      {/* Kanıt */}
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">Fotoğraf / video kanıtı</span>
          <span className="text-xs text-slate-400">İsteğe bağlı · görsel 3 MB, video 4 MB</span>
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={() => evidenceRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            if (!uploading) void uploadEvidence(e.dataTransfer.files)
          }}
          className={`flex w-full items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-5 text-sm transition ${
            dragging
              ? "border-indigo-400 bg-indigo-50 text-indigo-700"
              : "border-slate-200 text-slate-500 hover:border-indigo-300 hover:bg-slate-50"
          } disabled:cursor-wait disabled:opacity-70`}
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
          ) : (
            <ImagePlus className="h-5 w-5" />
          )}
          {uploading ? "Yükleniyor…" : dragging ? "Bırakın" : "Dosya seçin veya buraya sürükleyin"}
        </button>
        <input
          ref={evidenceRef}
          type="file"
          accept="image/*,.heic,.heif,video/mp4,video/webm,video/quicktime"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && void uploadEvidence(e.target.files)}
        />
        {data.evidenceUrls.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.evidenceUrls.map((url) => {
              const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(url)
              const name = decodeURIComponent(url.split("/").pop()?.split("?")[0] ?? "dosya")
              return (
                <li
                  key={url}
                  className="group relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                  title={name}
                >
                  {isVideo ? (
                    <span className="flex h-full w-full items-center justify-center text-slate-400">
                      <Video className="h-6 w-6" />
                    </span>
                  ) : (
                    <img src={url} alt={name} className="h-full w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => onPatch({ evidenceUrls: data.evidenceUrls.filter((u) => u !== url) })}
                    aria-label={`${name} kanıtını kaldır`}
                    className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-slate-500 shadow hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
