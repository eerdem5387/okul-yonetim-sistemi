import assert from "node:assert/strict"
import { applyPermissionChanges, buildPermissionMatrix, commonPermissionMatrix, matrixChanges } from "../permissions/matrix"

const row = (key: string, granted = true) => ({ module: key.split(".")[0], action: key.split(".")[1], granted })
const defaults = new Set(["clubs.view"])
const a = buildPermissionMatrix([row("exams.view"), row("exams.edit")], defaults)
const b = buildPermissionMatrix([row("exams.view"), row("clubs.view", false)], defaults)
const get = (m: typeof a, key: string) => m.flatMap((x) => x.actions).find((x) => x.key === key)!

const common = commonPermissionMatrix([a, b])
assert.equal(get(common, "exams.view").granted, true)
assert.deepEqual([get(common, "exams.edit").granted, get(common, "exams.edit").partial], [null, 1])
assert.deepEqual([get(common, "clubs.view").granted, get(common, "clubs.view").partial], [null, 1])
assert.equal(get(common, "randevularim.view").partial, undefined)
assert.equal(get(commonPermissionMatrix([]), "exams.view").granted, null)

// Yalnızca açılan yetki eklenir; kişilerin farklı yetkileri korunur
const after = common.map((m) => (m.module === "randevularim" ? { ...m, actions: m.actions.map((x) => ({ ...x, granted: true })) } : m))
const changes = matrixChanges(common, after)
assert.deepEqual(changes, [row("randevularim.view")])
const keys = (m: typeof a) => applyPermissionChanges(m, changes).map((e) => `${e.module}.${e.action}`).sort()
assert.deepEqual(keys(a), ["clubs.view", "exams.edit", "exams.view", "randevularim.view"])
assert.deepEqual(keys(b), ["exams.view", "randevularim.view"])
assert.deepEqual(applyPermissionChanges(b, [row("exams.view", false)]), [])
assert.deepEqual(matrixChanges(common, common), [])
console.log("permission-bulk: tamam")
