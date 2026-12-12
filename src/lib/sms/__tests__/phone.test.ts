import assert from "node:assert/strict"
import { maskPhone, normalizeTrMobile } from "../phone"

assert.equal(normalizeTrMobile("0532 123 45 67"), "5321234567")
assert.equal(normalizeTrMobile("+90 (532) 123-4567"), "5321234567")
assert.equal(normalizeTrMobile("905321234567"), "5321234567")
assert.equal(normalizeTrMobile("5321234567"), "5321234567")
assert.equal(normalizeTrMobile("0212 123 45 67"), null) // sabit hat
assert.equal(normalizeTrMobile("123"), null)
assert.equal(normalizeTrMobile(null), null)
assert.equal(maskPhone("5321234567"), "053•• ••• •• 67")
console.log("sms phone: ok")
