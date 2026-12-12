"use client"

/**
 * Öğretmen / rehberlik panosu bölümleri. Veri: /api/hr/staff/[id]/overview (StaffOverview).
 * Grafik renkleri öğrenci panosuyla aynı (VIZ): tek seri mavi, eksik turuncu, değerler her zaman yazıyla da verilir.
 */
import Link from "next/link"
import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronRight, CircleDashed, Clock } from "lucide-react"
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { StaffOverview } from "@/lib/duties/overview"
import type { DutyRuleResult } from "@/lib/duties/compute"
import { DUTY_RULE_LABELS, DUTY_STATUS_LABELS, type DutyRuleKey, type DutyStatus } from "@/lib/duties/rules"
import { ChartCard, EmptyState, Segmented, StatTile, TooltipBox } from "@/components/student-dashboard/primitives"
import { VIZ } from "@/components/student-dashboard/palette"

const STATUS_STYLE: Record<DutyStatus, { cls: string; icon: typeof CheckCircle2 }> = {
  ok: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", icon: CheckCircle2 },
  soon: { cls: "bg-amber-50 text-amber-800 ring-amber-200", icon: Clock },
  late: { cls: "bg-orange-50 text-orange-800 ring-orange-200", icon: AlertTriangle },
  critical: { cls: "bg-red-50 text-red-800 ring-red-200", icon: AlertTriangle },
  none: { cls: "bg-gray-50 text-gray-600 ring-gray-200", icon: CircleDashed },
}

export function DutyStatusBadge({ status }: { status: DutyStatus }) {
  const s = STATUS_STYLE[status]
  const Icon = s.icon
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {DUTY_STATUS_LABELS[status]}
    </span>
  )
}

const dayFmt = (key: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("tr-TR", { ...opts, timeZone: "UTC" })
const isoFmt = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" })

// ── Sorumluluk kartları ──────────────────────────────────────────────────────────────

export function DutyResultCards({ results, compact = false }: { results: DutyRuleResult[]; compact?: boolean }) {
  if (!results.length) return null
  return (
    <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4"}`}>
      {results.map((r) => (
        <StatTile
          key={r.rule}
          label={r.label}
          value={r.pct === null ? "—" : `%${r.pct}`}
          hint={
            <span className="flex flex-col gap-1">
              <span>{r.summary}</span>
              <span>
                <DutyStatusBadge status={r.status} />
              </span>
            </span>
          }
        />
      ))}
    </div>
  )
}

/** Bekleyen işler: kural başına ilk kalemler, bağlantılı */
export function PendingList({ results, limitPerRule = 6 }: { results: DutyRuleResult[]; limitPerRule?: number }) {
  const open = results.filter((r) => r.open > 0)
  if (!open.length) {
    return (
      <EmptyState icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" />} title="Bekleyen iş yok">
        Takip edilen tüm sorumluluklar güncel.
      </EmptyState>
    )
  }
  return (
    <div className="space-y-4">
      {open.map((r) => (
        <div key={r.rule}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-gray-900">
              {r.label} <span className="font-normal text-gray-500">· {r.open} bekleyen</span>
            </h4>
            {r.quiet && <span className="text-xs text-gray-500">Henüz hatırlatma zamanı değil</span>}
          </div>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white">
            {r.missing.slice(0, limitPerRule).map((m) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-gray-900">{m.label}</span>
                    {m.detail && <span className="block truncate text-xs text-gray-500">{m.detail}</span>}
                  </span>
                  {m.severity === "critical" && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200">Kritik</span>
                  )}
                  {m.href && <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />}
                </>
              )
              return (
                <li key={m.key}>
                  {m.href ? (
                    <Link href={m.href} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 px-3 py-2">{body}</div>
                  )}
                </li>
              )
            })}
            {r.open > limitPerRule && (
              <li className="px-3 py-2 text-xs text-gray-500">… ve {r.open - Math.min(limitPerRule, r.missing.length)} kalem daha</li>
            )}
          </ul>
        </div>
      ))}
    </div>
  )
}

// ── Genel bakış ──────────────────────────────────────────────────────────────────────

export function StaffOverviewPanel({ data }: { data: StaffOverview }) {
  const results = useMemo(() => data.report?.results ?? [], [data.report])
  const rules = useMemo(() => [...new Set(results.map((r) => r.rule))], [results])
  const [rule, setRule] = useState<DutyRuleKey | null>(rules[0] ?? null)
  const activeRule = rule && rules.includes(rule) ? rule : rules[0] ?? null
  const series = useMemo(
    () =>
      data.history
        .filter((h) => h.rule === activeRule && h.expected > 0)
        .map((h) => ({ week: h.weekStart, pct: Math.round((Math.min(h.done, h.expected) / h.expected) * 100), done: h.done, expected: h.expected })),
    [data.history, activeRule]
  )

  if (!data.hasActiveYear) {
    return <EmptyState title="Aktif eğitim yılı yok">Sorumluluk takibi aktif eğitim yılında çalışır.</EmptyState>
  }
  if (!data.report || !results.length) {
    return (
      <EmptyState title="Takip edilen sorumluluk yok">
        Bu personelin ders programında dersi ya da rehberliğinden sorumlu olduğu sınıf yok.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-4">
      {data.trackingSince && (
        <p className="text-xs text-gray-500">
          Sorumluluk takibi {dayFmt(data.trackingSince, { day: "numeric", month: "long", year: "numeric" })} tarihinde başladı; öncesindeki eksikler
          sayılmaz.
        </p>
      )}
      <DutyResultCards results={results} />

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <ChartCard
            title="Haftalık uyum"
            subtitle="Haftanın sonunda beklenenin ne kadarı yapılmıştı (%)"
            actions={
              rules.length > 1 && activeRule ? (
                <Segmented
                  label="Kural"
                  value={activeRule}
                  options={rules.map((r) => ({ value: r, label: DUTY_RULE_LABELS[r] }))}
                  onChange={(v) => setRule(v)}
                />
              ) : undefined
            }
            table={
              series.length ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500">
                      <th className="py-1 font-medium">Hafta</th>
                      <th className="py-1 font-medium">Yapılan / beklenen</th>
                      <th className="py-1 font-medium">Uyum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {series.map((s) => (
                      <tr key={s.week} className="border-t border-gray-100">
                        <td className="py-1">{dayFmt(s.week)}</td>
                        <td className="py-1">
                          {s.done} / {s.expected}
                        </td>
                        <td className="py-1">%{s.pct}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : undefined
            }
          >
            {series.length < 2 ? (
              <EmptyState title="Henüz yeterli geçmiş yok">
                Uyum geçmişi her akşam kaydedilir; grafik ikinci haftadan itibaren dolar.
                {series.length === 1 && ` Bu hafta: %${series[0]!.pct}.`}
              </EmptyState>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                    <CartesianGrid stroke={VIZ.grid} vertical={false} />
                    <XAxis dataKey="week" tickFormatter={(v: string) => dayFmt(v)} tick={{ fill: VIZ.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `%${v}`} tick={{ fill: VIZ.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <ReferenceLine y={100} stroke={VIZ.grid} />
                    <Tooltip
                      cursor={{ stroke: VIZ.axis, strokeDasharray: "3 3" }}
                      content={({ active, payload }) => {
                        const p = active && payload?.[0]?.payload as (typeof series)[number] | undefined
                        if (!p) return null
                        return (
                          <TooltipBox
                            title={`${dayFmt(p.week)} haftası`}
                            rows={[
                              { label: "Uyum", value: `%${p.pct}`, color: VIZ.student },
                              { label: "Yapılan / beklenen", value: `${p.done} / ${p.expected}` },
                            ]}
                          />
                        )
                      }}
                    />
                    <Line type="monotone" dataKey="pct" stroke={VIZ.student} strokeWidth={2} dot={{ r: 4, fill: VIZ.student, stroke: VIZ.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>
        <div className="xl:col-span-2">
          <ChartCard title="Bekleyen işler" subtitle="En yeniden eskiye; tıklayınca ilgili ekrana gider">
            <PendingList results={results} />
          </ChartCard>
        </div>
      </div>
    </div>
  )
}

// ── Sınıflar ─────────────────────────────────────────────────────────────────────────

export function StaffClassesPanel({ data }: { data: StaffOverview }) {
  if (!data.classes.length && !data.counselorClasses.length) return <EmptyState title="Bu yıl sınıf ataması yok" />
  return (
    <div className="space-y-4">
      {data.classes.length > 0 && (
        <ChartCard title="Girdiği sınıflar" subtitle={`${data.classes.length} sınıf, haftada ${data.classes.reduce((s, c) => s + c.weeklyLessons, 0)} ders`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500">
                  <th className="py-2 font-medium">Sınıf</th>
                  <th className="py-2 font-medium">Dersler</th>
                  <th className="py-2 text-right font-medium">Haftalık ders</th>
                  <th className="py-2 text-right font-medium">Öğrenci</th>
                </tr>
              </thead>
              <tbody>
                {data.classes.map((c) => (
                  <tr key={c.classId} className="border-t border-gray-100">
                    <td className="py-2 font-medium text-gray-900">{c.name}</td>
                    <td className="py-2 text-gray-700">{c.subjects.join(", ")}</td>
                    <td className="py-2 text-right tabular-nums">{c.weeklyLessons}</td>
                    <td className="py-2 text-right tabular-nums">{c.studentCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      )}
      {data.counselorClasses.length > 0 && (
        <ChartCard title="Rehberliğinden sorumlu olduğu sınıflar">
          <div className="flex flex-wrap gap-2">
            {data.counselorClasses.map((c) => (
              <span key={c.id} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm">
                <span className="font-medium text-gray-900">{c.name}</span> <span className="text-gray-500">· {c.studentCount} öğrenci</span>
              </span>
            ))}
          </div>
        </ChartCard>
      )}
    </div>
  )
}

// ── Ödev geçmişi ─────────────────────────────────────────────────────────────────────

export function StaffHomeworkPanel({ data }: { data: StaffOverview }) {
  if (!data.homeworks.length) return <EmptyState title="Bu yıl ödev verilmemiş" />
  return (
    <ChartCard title="Ödev geçmişi" subtitle={`Bu yıl verilen son ${data.homeworks.length} ödev`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500">
              <th className="py-2 font-medium">Ödev</th>
              <th className="py-2 font-medium">Sınıf</th>
              <th className="py-2 font-medium">Verildi</th>
              <th className="py-2 font-medium">Teslim</th>
              <th className="py-2 text-right font-medium">Tamamlayan</th>
            </tr>
          </thead>
          <tbody>
            {data.homeworks.map((h) => {
              const rate = h.assigned ? Math.round((h.completed / h.assigned) * 100) : null
              return (
                <tr key={h.id} className="border-t border-gray-100">
                  <td className="py-2 font-medium text-gray-900">{h.title}</td>
                  <td className="py-2 text-gray-700">{h.className ?? "Seçili öğrenciler"}</td>
                  <td className="py-2 text-gray-700">{isoFmt(h.createdAt)}</td>
                  <td className="py-2 text-gray-700">{isoFmt(h.dueDate)}</td>
                  <td className="py-2 text-right tabular-nums">
                    {h.completed} / {h.assigned}
                    {rate !== null && <span className="ml-1 text-gray-500">(%{rate})</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </ChartCard>
  )
}

// ── Yoklama takvimi ──────────────────────────────────────────────────────────────────

type CellKind = "full" | "partial" | "none" | "leave" | "off" | "future"
const CELL: Record<CellKind, { bg: string; label: string; border?: string }> = {
  full: { bg: VIZ.student, label: "Tümü alındı" },
  partial: { bg: VIZ.studentSoft, label: "Bir kısmı alındı" },
  none: { bg: VIZ.wrong, label: "Hiç alınmadı" },
  leave: { bg: "#ffffff", label: "İzinli", border: VIZ.average },
  off: { bg: "#f3f3f3", label: "Ders yok / tatil" },
  future: { bg: "transparent", label: "" },
}

export function StaffAttendancePanel({ data }: { data: StaffOverview }) {
  const days = data.attendanceDays
  const weeks = useMemo(() => {
    if (!days.length) return []
    const first = days[0]!.day
    const wd = new Date(`${first}T00:00:00Z`).getUTCDay() || 7
    const pad = wd - 1
    const cells: Array<(typeof days)[number] | null> = [...Array(pad).fill(null), ...days]
    const out: Array<Array<(typeof days)[number] | null>> = []
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7).concat(Array(Math.max(0, 7 - cells.slice(i, i + 7).length)).fill(null)))
    return out
  }, [days])
  const totals = useMemo(() => {
    let expected = 0
    let done = 0
    for (const d of days) {
      expected += d.expected
      done += d.done
    }
    return { expected, done, pct: expected ? Math.round((done / expected) * 100) : null }
  }, [days])

  if (!days.length) return <EmptyState title="Yoklama beklenen ders yok">Ders programında bu dönem dersi bulunmuyor.</EmptyState>

  const kind = (d: (typeof days)[number]): CellKind =>
    d.leave ? "leave" : d.noSchool || d.expected === 0 ? "off" : d.done === d.expected ? "full" : d.done === 0 ? "none" : "partial"

  return (
    <ChartCard
      title="Yoklama takvimi"
      subtitle={`Dönem başından bugüne: ${totals.expected} dersin ${totals.done}'inde yoklama alındı${totals.pct !== null ? ` (%${totals.pct})` : ""}`}
    >
      <div className="overflow-x-auto">
        <table className="border-separate" style={{ borderSpacing: 3 }}>
          <thead>
            <tr>
              <th />
              {["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((d) => (
                <th key={d} className="px-1 text-center text-[11px] font-medium text-gray-500">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => {
              const firstDay = w.find(Boolean)
              return (
                <tr key={i}>
                  <td className="pr-2 text-right text-[11px] text-gray-500 tabular-nums">{firstDay ? dayFmt(firstDay.day) : ""}</td>
                  {w.map((d, j) => {
                    if (!d) return <td key={j} className="h-6 w-8" />
                    const k = kind(d)
                    const c = CELL[k]
                    const title = `${dayFmt(d.day, { weekday: "long", day: "numeric", month: "long" })}: ${
                      k === "off" ? c.label : k === "leave" ? "İzinli" : `${d.done} / ${d.expected} ders`
                    }`
                    return (
                      <td key={j} className="p-0">
                        <div
                          title={title}
                          aria-label={title}
                          className="h-6 w-8 rounded"
                          style={{ background: c.bg, border: c.border ? `1.5px dashed ${c.border}` : undefined }}
                        />
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-600">
        {(["full", "partial", "none", "leave", "off"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-4 rounded-sm" style={{ background: CELL[k].bg, border: CELL[k].border ? `1.5px dashed ${CELL[k].border}` : undefined }} />
            {CELL[k].label}
          </span>
        ))}
      </div>
    </ChartCard>
  )
}

// ── Görüşler ─────────────────────────────────────────────────────────────────────────

export function StaffCommentsPanel({ data }: { data: StaffOverview }) {
  if (!data.comments.length) return <EmptyState title="Bu yıl öğrenci görüşü girilmemiş" />
  const positive = data.comments.filter((c) => c.isPositive).length
  return (
    <ChartCard title="Öğrenci görüşleri" subtitle={`Son ${data.comments.length} görüş · ${positive} olumlu, ${data.comments.length - positive} olumsuz`}>
      <ul className="divide-y divide-gray-100">
        {data.comments.map((c) => (
          <li key={c.id} className="py-2.5">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/students/${c.studentId}`} className="text-sm font-medium text-gray-900 hover:underline">
                {c.studentName}
              </Link>
              <span className="text-xs text-gray-500">{isoFmt(c.createdAt)}</span>
            </div>
            <p className="mt-0.5 text-sm text-gray-700">
              <span
                className={`mr-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ${c.isPositive ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-orange-50 text-orange-800 ring-orange-200"}`}
              >
                {c.isPositive ? "Olumlu" : "Olumsuz"}
              </span>
              {c.preview}
            </p>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}

// ── Rehberlik ────────────────────────────────────────────────────────────────────────

const EXAM_STATUS: Record<string, string> = {
  DRAFT: "Taslak",
  CONFIGURED: "Hazırlanıyor",
  READY_FOR_SCAN: "Okutmaya açık",
  SCANNING: "Okutuluyor",
  IN_REVIEW: "Kontrolde",
  PUBLISHED: "Yayınlandı",
  ARCHIVED: "Arşivde",
}

export function StaffCounselingPanel({ data }: { data: StaffOverview }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Sınavlar" subtitle="Hazırladığı ya da sınıflarındaki sınavlar">
        {data.exams.length === 0 ? (
          <EmptyState title="Bu yıl sınav yok" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {data.exams.map((e) => (
              <li key={e.id}>
                <Link href={`/rehberlik/sinavlar/${e.id}`} className="flex items-center gap-3 py-2 hover:bg-gray-50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-900">{e.name}</span>
                    <span className="block text-xs text-gray-500">
                      {dayFmt(e.examDate, { day: "numeric", month: "long", year: "numeric" })} · {e.results} sonuç
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${e.status === "PUBLISHED" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-gray-50 text-gray-700 ring-gray-200"}`}
                  >
                    {EXAM_STATUS[e.status] ?? e.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ChartCard>
      <ChartCard title="Veli görüşmeleri" subtitle="Sorumlu olduğu sınıflardaki öğrenciler">
        {data.parentMeetings.length === 0 ? (
          <EmptyState title="Bu yıl veli görüşmesi yok" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {data.parentMeetings.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <Link href={`/students/${m.studentId}?tab=meetings`} className="text-sm font-medium text-gray-900 hover:underline">
                  {m.studentName}
                </Link>
                <span className="text-xs text-gray-500">{isoFmt(m.meetingDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </ChartCard>
    </div>
  )
}
