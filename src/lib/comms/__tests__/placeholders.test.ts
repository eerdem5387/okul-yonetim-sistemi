import assert from "node:assert/strict"
import { analyzeTemplate, fillInputType, formatFills, renderTemplate } from "../placeholders"

const t = "Sayın {{ALICI_AD_SOYAD}}, [Olay tarihi] günü [Ders saati] dersi."
const r = (n: string, f: Record<string, string>) => renderTemplate(t, "notice", { ALICI_AD_SOYAD: n }, formatFills(f))
assert.equal(r("Ayşe Yılmaz", { "Olay tarihi": "2026-12-03", "Ders saati": "2" }), "Sayın Ayşe Yılmaz, 03.12.2026 günü 2 dersi.")
assert.equal(r("Mehmet Kaya", { "Olay tarihi": "2026-12-04", "Ders saati": "5" }), "Sayın Mehmet Kaya, 04.12.2026 günü 5 dersi.")
// Eski yazımlar
assert.equal(renderTemplate("{{ ad_soyad }} [ALICI_AD_SOYAD]", "notice", { ALICI_AD_SOYAD: "A B" }), "A B A B")
// $ ve alan benzeri değerler yeniden yorumlanmaz
assert.equal(renderTemplate("[Not metni]", "notice", {}, { "Not metni": "$& {{GOREV}} [X y]" }), "$& {{GOREV}} [X y]")
// Boş değer alanı silmez
assert.equal(renderTemplate("{{BRANS}}", "notice", { BRANS: " " }), "{{BRANS}}")
assert.deepEqual(analyzeTemplate("notice", "{{AD}} {{VELI_AD_SOYAD}} {{GOREV}} [Ders] [1]"), {
  fills: ["Ders"], autos: ["GOREV"], unknown: ["{{AD}}", "{{VELI_AD_SOYAD}}"],
})
assert.deepEqual(analyzeTemplate("notice", "Sayın {{ALICI_AD_SOYAD").unknown, ["{{ … }}"])
assert.equal(renderTemplate("[constructor]", "notice", {}, {}), "[constructor]")
assert.equal(fillInputType("Son teslim tarihi"), "date")
assert.equal(fillInputType("Toplantı saati"), "time")
assert.equal(fillInputType("Ders saati"), "text")
assert.equal(fillInputType("Duyuru metni"), "long")
console.log("placeholders: tamam")
