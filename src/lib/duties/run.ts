/**
 * Günlük sorumluluk işi (Vercel Cron):
 * - evening (17:30): her personelin kurallarını hesaplar, günlük uyum kaydını yazar, yeni eksikleri
 *   kişiye hatırlatır, kritik eksikleri yöneticilere bildirir.
 * - morning (07:30): açık işleri olan personele sabah özeti; pazartesi yöneticilere haftalık özet.
 *
 * Aynı kalem için hatırlatma bir kez gider (DutyReminder). dryRun: hiçbir şey yazılmaz, gönderilecekler döner.
 */
import { prisma } from "@/lib/prisma"
import { notifyStaff } from "@/lib/neredeyiz/notify"
import { HR_ADMIN_DEPARTMENTS } from "@/lib/hr/constants"
import {
  computeStaffDuties,
  ensureDutyStartDay,
  loadDutyContext,
  trackedStaffIds,
  writeSnapshots,
  type DutyContext,
  type DutyMissingItem,
  type StaffDutyReport,
} from "./compute"
import { isoWeekKey, isoWeekday } from "./pure"
import { DUTY_RULE_LABELS, type DutyRuleKey } from "./rules"

export type DutyRunMode = "evening" | "morning"

type PlannedMessage = { staffIds: string[]; title: string; message: string; priority: "NORMAL" | "HIGH"; href: string }
type PlannedReminder = { staffId: string; rule: string; itemKey: string; level: "remind" | "escalate" | "digest" | "weekly" }

export type DutyRunResult = {
  mode: DutyRunMode
  day: string
  staffCount: number
  snapshots: number
  messages: PlannedMessage[]
  reminders: number
  durationMs: number
  skipped?: string
}

const PARALLEL = 4

async function computeAll(ctx: DutyContext): Promise<StaffDutyReport[]> {
  const ids = await trackedStaffIds(ctx)
  const out: StaffDutyReport[] = []
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const batch = await Promise.all(ids.slice(i, i + PARALLEL).map((id) => computeStaffDuties(id, ctx).catch(() => null)))
    for (const r of batch) if (r) out.push(r)
  }
  return out
}

async function alreadySent(keys: PlannedReminder[]): Promise<Set<string>> {
  if (!keys.length) return new Set()
  const rows = await prisma.dutyReminder.findMany({
    where: { OR: keys.map((k) => ({ staffId: k.staffId, rule: k.rule, itemKey: k.itemKey, level: k.level })) },
    select: { staffId: true, rule: true, itemKey: true, level: true },
  })
  return new Set(rows.map((r) => `${r.staffId}|${r.rule}|${r.itemKey}|${r.level}`))
}

const rk = (k: PlannedReminder) => `${k.staffId}|${k.rule}|${k.itemKey}|${k.level}`

function describeItems(items: Array<{ rule: DutyRuleKey; item: DutyMissingItem }>): string {
  const byRule = new Map<DutyRuleKey, DutyMissingItem[]>()
  for (const x of items) byRule.set(x.rule, [...(byRule.get(x.rule) ?? []), x.item])
  return [...byRule.entries()]
    .map(([rule, list]) => {
      const first = list[0]!
      const head = `${first.label}${first.detail ? ` (${first.detail})` : ""}`
      return `${DUTY_RULE_LABELS[rule]}: ${head}${list.length > 1 ? ` ve ${list.length - 1} tane daha` : ""}`
    })
    .join(" · ")
}

function hrefFor(rule: DutyRuleKey, isCounselor: boolean): string {
  if (rule === "attendance") return "/ogretmen/yoklama"
  if (rule === "homework") return "/ogretmen/odevler"
  if (rule === "neredeyiz") return "/ogretmen/gecikmeler"
  return isCounselor ? "/rehberlik" : "/ogretmen"
}

async function adminIds(): Promise<string[]> {
  const rows = await prisma.staff.findMany({ where: { isActive: true, department: { in: HR_ADMIN_DEPARTMENTS } }, select: { id: true } })
  return rows.map((r) => r.id)
}

export async function runDuties(opts: { mode: DutyRunMode; dryRun?: boolean; now?: Date }): Promise<DutyRunResult> {
  const t0 = Date.now()
  const now = opts.now ?? new Date()
  let ctx = await loadDutyContext(now)
  const empty = (skipped: string, day = ""): DutyRunResult => ({
    mode: opts.mode,
    day,
    staffCount: 0,
    snapshots: 0,
    messages: [],
    reminders: 0,
    durationMs: Date.now() - t0,
    skipped,
  })
  if (!ctx) return empty("Aktif eğitim yılı yok")
  if (ctx.today < ctx.year.startKey || ctx.today > ctx.year.endKey) return empty("Eğitim yılı dışında", ctx.today)
  if (isoWeekday(ctx.today) >= 6) return empty("Hafta sonu", ctx.today)

  // İlk çalıştırmada takip başlangıcı bugün olarak yazılır (geçmiş eksikler hatırlatılmaz)
  if (!opts.dryRun) {
    const start = await ensureDutyStartDay(ctx.today)
    if (start !== ctx.startDay) ctx = (await loadDutyContext(now))!
  }

  const reports = await computeAll(ctx)
  const messages: PlannedMessage[] = []
  const reminders: PlannedReminder[] = []
  const admins = await adminIds()

  if (opts.mode === "evening") {
    // 1) Kişiye: henüz hatırlatılmamış eksikler
    const candidate: Array<{ report: StaffDutyReport; rule: DutyRuleKey; item: DutyMissingItem }> = []
    for (const report of reports) {
      for (const res of report.results) {
        if (!ctx.rules[res.rule].remind || res.quiet) continue
        for (const item of res.missing) candidate.push({ report, rule: res.rule, item })
      }
    }
    const remindKeys = candidate.map((c) => ({ staffId: c.report.staff.id, rule: c.rule, itemKey: c.item.key, level: "remind" as const }))
    const sent = await alreadySent(remindKeys)
    const fresh = new Map<string, Array<{ rule: DutyRuleKey; item: DutyMissingItem }>>()
    candidate.forEach((c, i) => {
      if (sent.has(rk(remindKeys[i]!))) return
      reminders.push(remindKeys[i]!)
      fresh.set(c.report.staff.id, [...(fresh.get(c.report.staff.id) ?? []), { rule: c.rule, item: c.item }])
    })
    for (const report of reports) {
      const items = fresh.get(report.staff.id)
      if (!items?.length) continue
      const critical = items.some((x) => x.item.severity === "critical")
      messages.push({
        staffIds: [report.staff.id],
        title: items.length === 1 ? "Bekleyen bir sorumluluğunuz var" : `${items.length} bekleyen sorumluluğunuz var`,
        message: describeItems(items),
        priority: critical ? "HIGH" : "NORMAL",
        href: hrefFor(items[0]!.rule, report.roles.counselor && !report.roles.teacher),
      })
    }

    // 2) Yöneticiye: kritik eksikler (kural "yöneticiye bildir" açıksa), personel başına bir satır
    const escalations: Array<{ name: string; items: Array<{ rule: DutyRuleKey; item: DutyMissingItem }> }> = []
    const escKeys: PlannedReminder[] = []
    for (const report of reports) {
      const items: Array<{ rule: DutyRuleKey; item: DutyMissingItem }> = []
      for (const res of report.results) {
        if (!ctx.rules[res.rule].escalate || res.quiet) continue
        for (const item of res.missing) if (item.severity === "critical") items.push({ rule: res.rule, item })
      }
      if (!items.length) continue
      const keys = items.map((x) => ({ staffId: report.staff.id, rule: x.rule, itemKey: x.item.key, level: "escalate" as const }))
      const done = await alreadySent(keys)
      const newItems = items.filter((_, i) => !done.has(rk(keys[i]!)))
      if (!newItems.length) continue
      keys.forEach((k) => {
        if (!done.has(rk(k))) escKeys.push(k)
      })
      escalations.push({ name: `${report.staff.firstName} ${report.staff.lastName}`, items: newItems })
    }
    if (escalations.length && admins.length) {
      reminders.push(...escKeys)
      messages.push({
        staffIds: admins,
        title: `Sorumluluk takibi: ${escalations.length} personelde kritik eksik`,
        message: escalations
          .slice(0, 8)
          .map((e) => `${e.name} — ${describeItems(e.items)}`)
          .join("\n")
          .concat(escalations.length > 8 ? `\n… ve ${escalations.length - 8} personel daha` : ""),
        priority: "HIGH",
        href: "/personel",
      })
    }
  } else {
    // Sabah özeti: açık işi olan personele günde bir kez
    const digestKeys: PlannedReminder[] = []
    for (const report of reports) {
      const open = report.results.filter((r) => r.open > 0 && !r.quiet)
      if (!open.length) continue
      digestKeys.push({ staffId: report.staff.id, rule: "digest", itemKey: ctx.today, level: "digest" })
    }
    const sent = await alreadySent(digestKeys)
    for (const key of digestKeys) {
      if (sent.has(rk(key))) continue
      const report = reports.find((r) => r.staff.id === key.staffId)!
      const open = report.results.filter((r) => r.open > 0 && !r.quiet)
      reminders.push(key)
      messages.push({
        staffIds: [key.staffId],
        title: "Günaydın, bugün takip etmeniz gerekenler",
        message: open.map((r) => `${r.label}: ${r.open} bekleyen`).join(" · "),
        priority: "NORMAL",
        href: hrefFor(open[0]!.rule, report.roles.counselor && !report.roles.teacher),
      })
    }
    // Pazartesi: yöneticiye haftalık özet (uyumu en düşük personel)
    if (isoWeekday(ctx.today) === 1 && admins.length) {
      const week = isoWeekKey(ctx.today)
      const keys = admins.map((id) => ({ staffId: id, rule: "weekly", itemKey: week, level: "weekly" as const }))
      const done = await alreadySent(keys)
      const targets = keys.filter((k) => !done.has(rk(k)))
      if (targets.length) {
        const scored = reports
          .map((r) => {
            const exp = r.results.reduce((s, x) => s + x.expected, 0)
            const don = r.results.reduce((s, x) => s + Math.min(x.done, x.expected), 0)
            return { name: `${r.staff.firstName} ${r.staff.lastName}`, pct: exp ? Math.round((don / exp) * 100) : null, open: r.results.reduce((s, x) => s + x.open, 0) }
          })
          .filter((x) => x.pct !== null && x.open > 0)
          .sort((a, b) => a.pct! - b.pct!)
        reminders.push(...targets)
        messages.push({
          staffIds: targets.map((t) => t.staffId),
          title: "Haftalık sorumluluk özeti",
          message: scored.length
            ? `Uyumu en düşük: ${scored
                .slice(0, 8)
                .map((x) => `${x.name} %${x.pct}`)
                .join(", ")}. Ayrıntı için Personel Yönetimi'nde personelin panosuna bakın.`
            : "Bu hafta bekleyen önemli eksik yok.",
          priority: "NORMAL",
          href: "/personel",
        })
      }
    }
  }

  let snapshots = 0
  if (!opts.dryRun) {
    if (opts.mode === "evening") {
      for (const r of reports) {
        await writeSnapshots(r, ctx.today)
        snapshots += r.results.length
      }
    }
    for (const m of messages) {
      await notifyStaff({
        staffIds: m.staffIds,
        type: "SORUMLULUK",
        title: m.title,
        message: m.message,
        priority: m.priority,
        push: { kind: "duty", href: m.href },
      })
    }
    if (reminders.length) {
      await prisma.dutyReminder.createMany({
        data: reminders.map((r) => ({ ...r, channel: "notification" })),
        skipDuplicates: true,
      })
    }
  }

  return {
    mode: opts.mode,
    day: ctx.today,
    staffCount: reports.length,
    snapshots,
    messages,
    reminders: reminders.length,
    durationMs: Date.now() - t0,
  }
}

/** Eski kayıtların temizliği: hatırlatmalar 1 yıl, işlem geçmişi 2 yıl */
export async function pruneOldRecords(now: Date = new Date()) {
  const yearAgo = new Date(now.getTime() - 365 * 86400_000)
  const twoYearsAgo = new Date(now.getTime() - 2 * 365 * 86400_000)
  const [reminders, audit] = await Promise.all([
    prisma.dutyReminder.deleteMany({ where: { sentAt: { lt: yearAgo } } }),
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: twoYearsAgo } } }),
  ])
  return { reminders: reminders.count, audit: audit.count }
}
