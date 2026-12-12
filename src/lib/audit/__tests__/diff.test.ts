import assert from "node:assert/strict"
import { diffRecords, maskValue, snapshotRecord } from "../diff"

// Yalnızca değişen alanlar; updatedAt yok sayılır
const d = diffRecords(
  { firstName: "Ali", lastName: "Kaya", updatedAt: new Date(1), grade: "5" },
  { firstName: "Ali", lastName: "Kara", updatedAt: new Date(2), grade: "5" }
)
assert.deepEqual(d, { lastName: ["Kaya", "Kara"] })

// Değişiklik yoksa null
assert.equal(diffRecords({ a: 1 }, { a: 1 }), null)

// Şifre hiç yazılmaz, TC kısmen gizlenir
assert.equal(maskValue("password", "$2b$10$abc"), "•••")
assert.equal(maskValue("tcNumber", "12345678901"), "123••••••01")
const s = snapshotRecord({ password: "x", tcNumber: "12345678901", name: "A", parent: { id: "p" }, tags: ["a"] })
assert.deepEqual(s, { password: "•••", tcNumber: "123••••••01", name: "A", tags: ["a"] })

// Tarih ISO metne çevrilir
assert.deepEqual(diffRecords({ d: new Date("2026-01-01") }, { d: new Date("2026-01-02") }), {
  d: ["2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"],
})

console.log("audit diff: ok")
