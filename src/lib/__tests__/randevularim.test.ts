import assert from "node:assert/strict"
import { resolveHost } from "../renewal-appointments/server"
import { geriSayim, gorunumde, sureMetni, validateRandevu } from "../randevularim/rules"
import { gonderimAnahtari, hatirlatmaPlani, type HatirlatmaRandevusu } from "../randevularim/reminder-plan"
import { canSetResult, resultLinker, validateResult } from "../renewal-appointments/rules"
import { DEFAULT_DEPARTMENT_PERMISSIONS } from "../permissions/defaults"
import { NAV_HUBS, hubOfHref } from "../nav-hubs"

const hosts = [{ id: "m", name: "Müdür Bir", department: "Müdür" }]
const current = { hostId: "k", meetWith: "Kurucu Bir" }

// Listeden seçilen yetkilinin adı sunucuda yazılır; listede olmayan kişi reddedilir
assert.deepEqual(resolveHost({ hostId: "m" }, "başka ad", hosts), { hostId: "m", meetWith: "Müdür Bir" })
assert.equal(resolveHost({ hostId: "k" }, null, hosts), null)
// Var olan kişi, düzenleyenin listesinde olmasa da korunur
assert.deepEqual(resolveHost({ hostId: "k" }, null, hosts, current), current)
assert.deepEqual(resolveHost({ hostId: "" }, "Elle Yazılan", hosts, current), { hostId: null, meetWith: "Elle Yazılan" })
// hostId göndermeyen eski mobil sürüm
assert.deepEqual(resolveHost({}, "Kurucu Bir", [], current), current)
assert.deepEqual(resolveHost({}, "Elle Yazılan", [], current), { hostId: null, meetWith: "Elle Yazılan" })

const form = { studentName: " Ali ", parentName: "Veli", date: "2027-01-12", time: "14:30" }
const valid = validateRandevu(form)
assert.ok(valid.ok && valid.data.studentName === "Ali" && valid.data.appointmentAt.toISOString() === "2027-01-12T11:30:00.000Z")
assert.equal(validateRandevu({ ...form, date: "2027-02-31" }).ok, false)
assert.equal(validateRandevu({ ...form, parentName: " " }).ok, false)

// Modül hiçbir role kendiliğinden açılmaz
assert.ok(Object.values(DEFAULT_DEPARTMENT_PERMISSIONS).every((list) => list.every((p) => p.module !== "randevularim")))

// Yetkisi olmayan kişide aday/teklif sayfaları menüde tek başına kalır
assert.equal(hubOfHref("/teklif-gorusmeleri", ["/teklif-gorusmeleri"]), undefined)
assert.equal(hubOfHref("/teklif-gorusmeleri", ["/teklif-gorusmeleri", "/randevularim"])?.id, "randevularim")
assert.ok(NAV_HUBS.find((h) => h.id === "kayit")?.tabs.some((t) => t.href === "/renewal/randevular"))
// Veli görüşmeleri, yetkisi olanda Randevularım sekmesidir; olmayanda Görüşmeler'de kalır
for (const href of ["/yonetim/parent-meetings", "/rehberlik/veli-gorusmeleri"]) {
  assert.equal(hubOfHref(href, [href, "/randevularim"])?.id, "randevularim")
  assert.equal(hubOfHref(href, [href])?.id, "gorusmeler")
}
assert.equal(hubOfHref("/rehberlik/gorusler", ["/rehberlik/gorusler", "/randevularim"])?.id, "gorusmeler")

const now = new Date("2026-12-28T07:00:00Z") // 10:00
const at = (dk: number) => new Date(now.getTime() + dk * 60_000)

// Sonuç: Geldi'de not, Gelmedi'de neden zorunlu; not göndermeyen eski mobil sürüm durumu değiştirebilir
assert.equal(validateResult({ status: "GELDI", resultNote: " " }, now).ok, false)
assert.equal(validateResult({ status: "GELMEDI", resultNote: "" }, now).ok, false)
assert.ok(validateResult({ status: "GELDI" }, now).ok && validateResult({ status: "IPTAL", resultNote: "" }, now).ok)
assert.equal(validateResult({ status: "PLANLANDI" }, now).ok, false)
const devam = validateResult({ status: "GELMEDI", resultNote: "Unuttu", followUp: { date: "2026-12-29", time: "09:00" } }, now)
assert.ok(devam.ok && devam.data.followUpAt?.toISOString() === "2026-12-29T06:00:00.000Z")
assert.equal(validateResult({ status: "GELDI", resultNote: "x", followUp: { date: "2026-12-28", time: "09:00" } }, now).ok, false)
assert.equal(validateResult({ status: "GELDI", resultNote: "x", followUp: { date: "", time: "" } }, now).ok, false)
assert.equal(validateResult({ status: "IPTAL", followUp: { date: "2026-12-29", time: "09:00" } }, now).ok, false)
assert.ok(canSetResult("PLANLANDI", "GELDI") && canSetResult("GELDI", "GELDI") && !canSetResult("GELDI", "GELMEDI"))

const bag = [
  { id: "a", previousId: null, status: "GELMEDI" as const, appointmentAt: at(-60), resultNote: "Unuttu", resultByName: "S" },
  { id: "b", previousId: "a", status: "PLANLANDI" as const, appointmentAt: at(60), resultNote: null, resultByName: null },
]
assert.equal(resultLinker(bag)(bag[0]).nextAt, at(60).toISOString())
assert.equal(resultLinker(bag)(bag[1]).previous?.resultNote, "Unuttu")
assert.equal(resultLinker([bag[0], { ...bag[1], status: "IPTAL" as const }])(bag[0]).nextAt, null)

const g = (dk: number, status: "PLANLANDI" | "GELDI" | "IPTAL" = "PLANLANDI", renewed = false) => ({ status, appointmentAt: at(dk).toISOString(), renewal: { renewed } })
assert.ok(gorunumde(g(-10), "bekleyen", now.getTime()) && gorunumde(g(-10), "bugun", now.getTime()) && !gorunumde(g(-10), "yaklasan", now.getTime()))
assert.ok(gorunumde(g(10), "yaklasan", now.getTime()) && !gorunumde(g(10, "IPTAL"), "bugun", now.getTime()) && gorunumde(g(10, "IPTAL"), "gecmis", now.getTime()))
assert.ok(!gorunumde(g(-10, "PLANLANDI", true), "bekleyen", now.getTime()) && gorunumde(g(-10, "PLANLANDI", true), "gecmis", now.getTime()))
assert.equal(geriSayim(4_835_000), "01:20:35")
assert.equal(geriSayim(2 * 86_400_000 + 4 * 3_600_000 + 5), "2 gün 4 sa")
assert.equal(sureMetni(-80 * 60_000), "1 sa 20 dk")

// Hatırlatmalar
const r = (id: string, dk: number, hostId: string | null = "h", from = now): HatirlatmaRandevusu => ({ id, hostId, category: "VELI", studentName: id, at: new Date(from.getTime() + dk * 60_000) })
const none = new Set<string>()
const turler = (rows: HatirlatmaRandevusu[], sent: ReadonlySet<string> = none, when = now, sek: string[] = []) => hatirlatmaPlani(rows, sek, sent, when).map((h) => `${h.staffId}:${h.tur}:${h.keys.length}`)
assert.deepEqual(turler([r("a", 31), r("b", -29), r("c", -400)]), [])
assert.deepEqual(turler([r("a", 30), r("b", 10), r("c", -30)]), ["h:yaklasan:2", "h:geciken:1"])
// Görüşecek kişisi olmayan randevu tek tek hatırlatılmaz
assert.deepEqual(turler([r("a", 20, null), r("b", -60, null)], none, now, ["s"]), [])
// Aynı bildirim iki kez gitmez; saati değişen randevu yeniden hatırlatılır
const gitti = new Set([gonderimAnahtari("h", "yaklasan", `a:${at(20).getTime()}`)])
assert.deepEqual(turler([r("a", 20)], gitti), [])
assert.deepEqual(turler([r("a", 25)], gitti), ["h:yaklasan:1"])
// Akşam özeti: yarının randevuları ve bekleyen sonuçlar, günde bir kez
const aksam = new Date("2026-12-28T15:10:00Z") // 18:10
const ozet = hatirlatmaPlani([r("a", 15 * 60, "h", aksam), r("b", 15 * 60, null, aksam), r("c", -2000, null, aksam)], ["s"], none, aksam)
assert.deepEqual(ozet.map((h) => `${h.staffId}:${h.tur}`), ["h:ozet", "s:ozet"])
assert.ok(ozet[1].message.includes("1 randevuda görüşecek kişi seçilmemiş") && ozet[1].message.includes("1 görüşmenin sonucu girilmedi"))
assert.deepEqual(turler([r("a", 15 * 60, "h", aksam)], new Set([gonderimAnahtari("h", "ozet", "2026-12-28")]), aksam), [])
assert.deepEqual(turler([r("a", 3 * 24 * 60, "h", aksam)], none, aksam), [])
console.log("randevularim: tamam")
