/**
 * Sohbet mesajları için uygunsuz içerik filtresi.
 * Kelime bazında çalışır; "sıkıntı", "amca", "götür" gibi masum kelimeler takılmaz.
 */
const EXACT = new Set(
  `amk amq aq amına amina amcık amcik göt götveren gotveren ibne ibneler piç piçler oç orospu orospular
  sik sikik sikim sikiş sikis siktir siktirgit yarrak yarak yavşak yavsak kahpe kaltak pezevenk puşt pust
  gavat dangalak gerizekalı gerizekali şerefsiz serefsiz fuck fucking fucker shit bitch asshole cunt whore slut dick porno porn`
    .split(/\s+/)
    .filter(Boolean)
)
const STEMS = ["orospu", "siktir", "sikey", "sikeri", "sikti", "pezeveng", "pezevenk", "yarrağ", "yarrag", "amcığ", "amına", "şerefsiz", "götver", "motherfuck"]
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", $: "s" }

export function containsProfanity(text: string): boolean {
  const words = text
    .toLocaleLowerCase("tr-TR")
    .split(/[^\p{L}\p{N}@$]+/u)
    .filter((w) => /\p{L}/u.test(w))
  return words.some((raw) => {
    const leet = raw.replace(/[01345@$]/g, (c) => LEET[c])
    return [raw, leet, leet.replace(/(.)\1{2,}/gu, "$1")].some((w) => EXACT.has(w) || STEMS.some((s) => w.startsWith(s)))
  })
}
