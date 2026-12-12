import assert from "node:assert/strict"
import { compareVersions, mergeMobileVersion, updateState } from "../version"

assert.ok(compareVersions("1.0.10", "1.0.9") > 0)
assert.ok(compareVersions("1.0.9", "1.0.10") < 0)
assert.equal(compareVersions("1.0", "1.0.0"), 0)
assert.ok(compareVersions("2.0.0", "1.9.9") > 0)

const p = { minVersion: "1.0.11", latestVersion: "1.0.12", url: "" }
assert.equal(updateState("1.0.10", p), "required")
assert.equal(updateState("1.0.11", p), "recommended")
assert.equal(updateState("1.0.12", p), "ok")
assert.equal(updateState("1.0.13", p), "ok")
assert.equal(updateState("", p), "ok")
assert.equal(updateState("1.0.10", { minVersion: "", latestVersion: "", url: "" }), "ok")

const m = mergeMobileVersion({ ios: { minVersion: "abc", latestVersion: "1.0.11", url: "javascript:x" }, message: "  x  " })
assert.equal(m.ios.minVersion, "")
assert.equal(m.ios.latestVersion, "1.0.11")
assert.equal(m.ios.url, "https://apps.apple.com/app/id6828342117")
assert.equal(m.message, "x")
console.log("mobile version: ok")
