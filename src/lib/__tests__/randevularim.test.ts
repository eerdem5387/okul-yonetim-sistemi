import assert from "node:assert/strict"
import { resolveHost } from "../renewal-appointments/server"
import { validateRandevu } from "../randevularim/rules"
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
console.log("randevularim: tamam")
