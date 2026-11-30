import assert from "node:assert/strict"
import { containsProfanity } from "../profanity"

for (const t of ["Siktir git", "orospuçocuğu", "AMK", "şerefsizler", "s1ktir", "siktiiiir git", "fuck you", "PİÇ"])
  assert.equal(containsProfanity(t), true, t)
for (const t of [
  "Sıkıntı yok, amcası götürecek", "Sinan'ın ödevi sık sık gecikiyor", "Amasya gezisi 12.10'da", "Müzik ve pikap",
  "Kaşarlı tost", "Göz kontrolü, götürülecek eşyalar", "Saat 14.30'da 5/A", "sikayetim var", "Ampul, aile", "Amin",
])
  assert.equal(containsProfanity(t), false, t)
console.log("profanity: tamam")
