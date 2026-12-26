"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { BriefcaseBusiness, ChevronRight, ClipboardCheck, GraduationCap, Users } from "lucide-react"
import { useMainNavigation } from "@/components/layout/sidebar"
import type { FounderOverview, GradeRow, NextYearSummary, YearSummary } from "@/lib/founder/types"

const nf = new Intl.NumberFormat("tr-TR")
export const num = (value: number) => nf.format(value)
const tl = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 })
const money = (value: number) => tl.format(value)
/** Yüzde; 0 ile 1 arası "1'den az" bilgisi kaybolmasın diye ondalıklı gösterilir */
export function pct(part: number, total: number) {
  if (total <= 0) return 0
  const value = (part / total) * 100
  return value > 0 && value < 10 ? Math.round(value * 10) / 10 : Math.round(value)
}
const pctText = (part: number, total: number) => `%${nf.format(pct(part, total))}`

export type YearMoney = { expectedIncome: number; collectedTotal: number } | null

export function Section({ id, title, hint, action, children }: { id: string; title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-baslik`} className="scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id={`${id}-baslik`} className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
            {title}
          </h2>
          {hint ? <p className="text-sm text-slate-500">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-200/60 sm:p-5 ${className}`}>{children}</div>
}

/** Menüde olmayan (yetki verilmemiş) sayfaya bağlantı verilmez; içerik düz gösterilir. */
export function PageLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const { navigation } = useMainNavigation()
  const path = href.split("?")[0]
  const allowed = navigation.some((item) => item.href !== "/" && (path === item.href || path.startsWith(`${item.href}/`)))
  if (!allowed) return <div className={className}>{children}</div>
  return (
    <Link href={href} className={`${className} transition hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400`}>
      {children}
    </Link>
  )
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">
      {children}
      <ChevronRight className="h-4 w-4" aria-hidden />
    </Link>
  )
}

export function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  )
}

function Fact({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

function Split({ year }: { year: YearSummary }) {
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-indigo-600" style={{ width: `${pct(year.renewed, year.total)}%` }} />
        <div className="h-full bg-sky-400" style={{ width: `${pct(year.newRegistrations, year.total)}%` }} />
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-3 text-sm">
        <p className="text-slate-600">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-600" aria-hidden />
          Kayıt yenileme <strong className="tabular-nums text-slate-900">{num(year.renewed)}</strong>
        </p>
        <p className="text-slate-600">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-400" aria-hidden />
          Yeni kayıt <strong className="tabular-nums text-slate-900">{num(year.newRegistrations)}</strong>
        </p>
      </div>
    </div>
  )
}

function YearHead({ year, badge, tone, caption }: { year: YearSummary; badge: string; tone: string; caption: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-base font-semibold text-slate-900">{year.label}</p>
        <p className="mt-3 text-5xl font-semibold leading-none tracking-tight tabular-nums text-slate-900">{num(year.total)}</p>
        <p className="mt-2 text-sm text-slate-500">{caption}</p>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{badge}</span>
    </div>
  )
}

export function ActiveYearCard({ year, finance }: { year: YearSummary; finance: YearMoney }) {
  return (
    <Panel className="flex flex-col gap-5">
      <YearHead year={year} badge="Aktif yıl" tone="bg-indigo-50 text-indigo-700" caption="kayıtlı öğrenci" />
      <Split year={year} />
      <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <Fact label="Kitap alan" value={num(year.books.received)} hint={`kaydını yenileyen ${num(year.renewed)} öğrenciden`} />
        <Fact label="Kitap almayan" value={num(year.books.notReceived)} />
      </dl>
      <div className="mt-auto border-t border-slate-100 pt-4">
        <dl className="grid grid-cols-2 gap-4">
          <Fact label="Beklenen gelir" value={finance ? money(finance.expectedIncome) : "—"} />
          <Fact label="Tahsil edilen" value={finance ? money(finance.collectedTotal) : "—"} />
        </dl>
        {finance && finance.expectedIncome > 0 ? (
          <div className="mt-3">
            <Bar value={pct(finance.collectedTotal, finance.expectedIncome)} color="bg-emerald-600" />
            <p className="mt-1.5 text-xs text-slate-500">Ücretlerin {pctText(finance.collectedTotal, finance.expectedIncome)} kadarı tahsil edildi</p>
          </div>
        ) : null}
      </div>
    </Panel>
  )
}

export function NextYearCard({ year, finance }: { year: NextYearSummary; finance: YearMoney }) {
  const left = year.renewable - year.renewedOfRenewable
  return (
    <Panel className="flex flex-col gap-5">
      <YearHead year={year} badge="Sonraki yıl" tone="bg-emerald-50 text-emerald-700" caption={`kayıt yapıldı · son 7 günde ${num(year.contracts.lastWeek)}`} />
      <Split year={year} />
      <div className="border-t border-slate-100 pt-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-slate-700">Kayıt yenileme ilerlemesi</p>
          <p className="text-lg font-semibold tabular-nums text-slate-900">{pctText(year.renewedOfRenewable, year.renewable)}</p>
        </div>
        <Bar value={pct(year.renewedOfRenewable, year.renewable)} color="bg-indigo-600" />
        <p className="mt-1.5 text-xs text-slate-500">
          {num(year.renewable)} öğrenciden {num(year.renewedOfRenewable)} yeniledi, <strong className="text-slate-700">{num(left)} öğrenci bekliyor</strong> (12. sınıflar
          hariç)
        </p>
      </div>
      <dl className="mt-auto grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <Fact label="Sözleşmelerin toplamı" value={money(year.contracts.tuition)} hint={`${num(year.contracts.count)} sözleşme, öğrenim ücreti`} />
        <Fact label="Tahsil edilen" value={finance ? money(finance.collectedTotal) : "—"} hint="muhasebeye işlenen" />
      </dl>
    </Panel>
  )
}

export function GradeTable({ rows, activeLabel, nextLabel }: { rows: GradeRow[]; activeLabel: string; nextLabel: string }) {
  return (
    <Panel className="min-w-0">
      <h3 className="text-sm font-semibold text-slate-900">Sınıf sınıf durum</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              <th scope="col" className="py-2 pr-2 text-left font-medium">Sınıf</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{activeLabel} öğrenci</th>
              <th scope="col" className="w-2/5 px-2 py-2 text-left font-medium">{nextLabel} için yenileyen</th>
              <th scope="col" className="py-2 pl-2 text-right font-medium">{nextLabel} yeni kayıt</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.grade} className="border-t border-slate-100">
                <th scope="row" className="whitespace-nowrap py-2.5 pr-2 text-left font-medium text-slate-900">{row.grade}. sınıf</th>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">{num(row.students)}</td>
                <td className="px-2 py-2.5">
                  {row.renewable ? (
                    <div className="flex items-center gap-3">
                      <div className="hidden flex-1 sm:block">
                        <Bar value={pct(row.renewed, row.students)} color="bg-indigo-600" />
                      </div>
                      <span className="w-24 shrink-0 tabular-nums text-slate-700">
                        <strong className="text-slate-900">{num(row.renewed)}</strong> · {pctText(row.renewed, row.students)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-500">Mezun olacak</span>
                  )}
                </td>
                <td className="py-2.5 pl-2 text-right tabular-nums text-slate-700">{num(row.nextNew)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function Row({ href, label, value, hint, strong }: { href: string; label: string; value: number; hint?: string; strong?: boolean }) {
  return (
    <PageLink href={href} className="flex min-h-12 items-center justify-between gap-3 px-2 py-2 hover:bg-slate-50">
      <span className="min-w-0">
        <span className="block text-sm text-slate-700">{label}</span>
        {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
      </span>
      <span className={`text-lg font-semibold tabular-nums ${strong ? "text-amber-700" : "text-slate-900"}`}>{num(value)}</span>
    </PageLink>
  )
}

export function PipelineCard({ next, pipeline }: { next: NextYearSummary; pipeline: FounderOverview["pipeline"] }) {
  const a = next.appointments
  return (
    <Panel>
      <h3 className="text-sm font-semibold text-slate-900">Yenileme randevuları</h3>
      <div className="-mx-2 mt-1 divide-y divide-slate-100">
        <Row href="/renewal/randevular" label="Bugün" value={a.today} />
        <Row href="/renewal/randevular" label="Bugün ve sonrası, bekleyen" value={a.upcoming} />
        <Row href="/renewal/randevular" label="Günü geçti, sonucu girilmedi" value={a.waitingResult} strong={a.waitingResult > 0} />
        <Row href="/renewal/randevular" label="Gelmedi" value={a.missed} hint={`gelen veli: ${num(a.came)}`} />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">Yeni kayıt adayları</h3>
      <div className="-mx-2 mt-1 divide-y divide-slate-100">
        <Row href="/basvurular" label="Bursluluk başvurusu" value={pipeline.scholarship} hint={`${next.label} · son 7 günde ${num(pipeline.scholarshipWeek)}`} />
        <Row href="/teklif-gorusmeleri" label="Açık teklif görüşmesi" value={pipeline.offers} />
        <Row href="/aday-ogrenci-tespiti" label="Takipteki aday öğrenci" value={pipeline.candidates} />
      </div>
    </Panel>
  )
}

const NOTICE_TYPE: Record<string, { label: string; tone: string }> = {
  IHTAR: { label: "İhtar", tone: "bg-rose-50 text-rose-700" },
  TALIMAT: { label: "Talimat", tone: "bg-indigo-50 text-indigo-700" },
  PERSONEL_DUYURU: { label: "Duyuru", tone: "bg-sky-50 text-sky-700" },
}

export function CommsPanel({ comms }: { comms: FounderOverview["comms"] }) {
  const { sent, seen } = comms.last30
  const mine = [
    { label: "Yanıtınızı bekleyen personel talebi", value: comms.pendingRequests, href: "/mesajlar?tab=requests" },
    { label: "Okumadığınız ileti", value: comms.unreadNotices, href: "/mesajlar" },
    { label: "Okumadığınız mesaj", value: comms.unreadMessages, href: "/mesajlar" },
    { label: "İncelenmeyi bekleyen şikâyet", value: comms.openReports, href: "/mesajlar" },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel className="flex flex-col gap-4">
        <div>
          <p className="text-sm font-medium text-slate-700">Personele giden iletiler, son 30 gün</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{sent > 0 ? `${pctText(seen, sent)} okundu` : "İleti yok"}</p>
          {sent > 0 ? (
            <div className="mt-3">
              <Bar value={pct(seen, sent)} color="bg-emerald-600" />
              <p className="mt-1.5 text-xs text-slate-500">
                {num(sent)} iletinin {num(sent - seen)} tanesi henüz okunmadı
              </p>
            </div>
          ) : null}
        </div>
        <div className="-mx-2 divide-y divide-slate-100 border-t border-slate-100">
          {mine.map((item) => (
            <Row key={item.label} href={item.href} label={item.label} value={item.value} strong={item.value > 0} />
          ))}
        </div>
      </Panel>
      <Panel className="lg:col-span-2">
        <h3 className="text-sm font-semibold text-slate-900">Son gönderilenler</h3>
        {comms.recent.length === 0 ? <p className="mt-3 text-sm text-slate-500">Henüz ileti gönderilmemiş.</p> : null}
        <ul className="mt-1 divide-y divide-slate-100">
          {comms.recent.map((item) => {
            const type = NOTICE_TYPE[item.type] ?? { label: "İleti", tone: "bg-slate-100 text-slate-700" }
            const done = item.seen === item.total
            return (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <span className={`hidden w-16 shrink-0 rounded-full py-0.5 text-center text-xs font-medium sm:block ${type.tone}`}>{type.label}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.subject}</p>
                  <p className="truncate text-xs text-slate-500">
                    {item.sender}
                    {item.recipient ? ` → ${item.recipient}` : ""} ·{" "}
                    {new Date(item.createdAt).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
                <div className="w-24 shrink-0 text-right">
                  <p className={`text-sm font-semibold tabular-nums ${done ? "text-emerald-700" : "text-slate-900"}`}>
                    {num(item.seen)}/{num(item.total)} okudu
                  </p>
                  <div className="mt-1">
                    <Bar value={pct(item.seen, item.total)} color={done ? "bg-emerald-600" : "bg-amber-500"} />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}

function Tile({ href, icon, label, value, hint }: { href: string; icon: ReactNode; label: string; value: ReactNode; hint: string }) {
  return (
    <PageLink href={href} className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-200/60 sm:p-5">
      <span className="flex items-center gap-2 text-sm text-slate-600">
        <span className="text-slate-400">{icon}</span>
        {label}
      </span>
      <span className="mt-3 text-3xl font-semibold leading-none tabular-nums tracking-tight text-slate-900">{value}</span>
      <span className="mt-2 text-xs leading-relaxed text-slate-500">{hint}</span>
    </PageLink>
  )
}

export function SchoolPanel({ school }: { school: FounderOverview["school"] }) {
  const a = school.attendance
  const day = a ? new Date(`${a.date}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" }) : ""
  const small = [
    { label: "Kulüp", value: school.clubs, href: "/clubs" },
    { label: "Bu yılki faaliyet", value: school.activities, href: "/faaliyet-yonetimi" },
    { label: "Bu yılki veli görüşmesi", value: school.parentMeetings, href: "/yonetim/parent-meetings" },
    { label: "Bu yılki sınav", value: school.exams, href: "/rehberlik/sinavlar" },
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile href="/students" icon={<GraduationCap className="h-4 w-4" />} label="Okuldaki öğrenci" value={num(school.students)} hint={`${num(school.classes)} şubede`} />
        <Tile
          href="/yoklamalar"
          icon={<ClipboardCheck className="h-4 w-4" />}
          label="Derse gelmeyen"
          value={a ? num(a.absent) : "—"}
          hint={a ? `${day}: yoklaması alınan ${num(a.taken)} öğrenciden en az bir derse gelmeyen` : "Henüz yoklama alınmadı"}
        />
        <Tile
          href="/personel"
          icon={<Users className="h-4 w-4" />}
          label="Personel"
          value={num(school.staff)}
          hint={`bugün izinli ${num(school.onLeave)} · onay bekleyen izin ${num(school.pendingLeaves)}`}
        />
        <Tile
          href="/ik-basvurular"
          icon={<BriefcaseBusiness className="h-4 w-4" />}
          label="Yeni iş başvurusu"
          value={num(school.hrNew)}
          hint={`görüşme aşamasında ${num(school.hrMeeting)}`}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {small.map((item) => (
          <PageLink key={item.label} href={item.href} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-3">
            <span className="text-sm text-slate-600">{item.label}</span>
            <span className="text-base font-semibold tabular-nums text-slate-900">{num(item.value)}</span>
          </PageLink>
        ))}
      </div>
    </div>
  )
}

/** Son 6 ayın gelir ve gideri */
export function TrendChart({ series }: { series: Array<{ month: string; income: number; expense: number }> }) {
  const max = Math.max(1, ...series.flatMap((m) => [m.income, m.expense]))
  const short = (value: number) =>
    value >= 1_000_000 ? `${nf.format(Math.round(value / 100_000) / 10)} mn` : value >= 1000 ? `${nf.format(Math.round(value / 1000))} bin` : num(value)
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Son 6 ay, gelir ve gider (₺)</h3>
        <p className="flex gap-3 text-xs text-slate-600">
          <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-emerald-600" aria-hidden />Gelir</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-rose-400" aria-hidden />Gider</span>
        </p>
      </div>
      <ul className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
        {series.map((m) => {
          const [y, mo] = m.month.split("-").map(Number)
          const name = new Date(y, mo - 1, 1).toLocaleDateString("tr-TR", { month: "short" })
          return (
            <li key={m.month} className="min-w-0 text-center" title={`${name}: gelir ${money(m.income)}, gider ${money(m.expense)}`}>
              <div className="flex h-32 items-end lg:h-56 justify-center gap-1" aria-hidden>
                <div className="w-1/3 max-w-7 rounded-t bg-emerald-600" style={{ height: `${Math.max(1, (m.income / max) * 100)}%` }} />
                <div className="w-1/3 max-w-7 rounded-t bg-rose-400" style={{ height: `${Math.max(1, (m.expense / max) * 100)}%` }} />
              </div>
              <p className="mt-2 border-t border-slate-200 pt-1.5 text-xs font-medium text-slate-700">{name}</p>
              <p className="truncate text-[11px] tabular-nums text-emerald-700">{short(m.income)}</p>
              <p className="truncate text-[11px] tabular-nums text-rose-700">{short(m.expense)}</p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function OverviewSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-label="Yükleniyor">
      {[0, 1].map((i) => (
        <div key={i} className="h-80 animate-pulse rounded-2xl border border-slate-200/60 bg-white/60" />
      ))}
    </div>
  )
}

