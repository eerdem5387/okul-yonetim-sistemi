/**
 * İşlem geçmişi için saf yardımcılar (Prisma'sız; birim testi yapılabilir).
 */

/** Kaydı tutulan modeller. "diff": güncellemede önceki değer okunur, yalnızca değişen alanlar yazılır.
 *  "data": çok sık yazılan tablolar; ek okuma yapılmaz, gönderilen veri yazılır. */
export const AUDITED_MODELS: Record<string, "diff" | "data"> = {
  Student: "diff",
  Parent: "diff",
  ParentStudent: "diff",
  NewRegistration: "diff",
  Renewal: "diff",
  RenewalAppointment: "diff",
  StaffAppointment: "diff",
  UniformContract: "diff",
  MealContract: "diff",
  ServiceContract: "diff",
  BookContract: "diff",
  Basvuru: "diff",
  YazOkuluBasvuru: "diff",
  FinanceExpenseRequest: "diff",
  FinanceCashbookEntry: "diff",
  Staff: "diff",
  StaffPermission: "diff",
  StaffLeave: "diff",
  AcademicYear: "diff",
  Class: "diff",
  ClassStudent: "diff",
  Schedule: "diff",
  Derslik: "diff",
  DerslikBlok: "diff",
  BurslulukSinavSalonu: "diff",
  BurslulukGozetmen: "diff",
  Exam: "diff",
  ExamResult: "data",
  Attendance: "data",
  Homework: "diff",
  StudentComment: "diff",
  ParentMeeting: "diff",
  Club: "diff",
  // Kartlı ödeme: para hareketleri kendi defterinde (WalletEntry, actor bilgisiyle) tutulur;
  // burada yalnızca ayar niteliğindeki kayıtlar izlenir.
  Card: "diff",
  TopUp: "diff",
  SpendingLimit: "diff",
  Product: "diff",
  ProductCategory: "diff",
  SalePoint: "diff",
  Terminal: "diff",
  CashSession: "diff",
}

/** Hiç yazılmayan alanlar */
const SECRET_FIELDS = new Set(["password", "token", "passwordHash", "resetToken", "deviceKeyHash", "pairingCodeHash"])
/** Kısmen gizlenen alanlar (TC Kimlik No vb.) */
const PARTIAL_FIELDS = new Set(["tcNumber", "studentTc", "parentTc", "tc"])
const SKIP_FIELDS = new Set(["updatedAt", "createdAt"])
const MAX_STRING = 500

export function maskValue(field: string, value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (SECRET_FIELDS.has(field)) return "•••"
  if (PARTIAL_FIELDS.has(field) && typeof value === "string") {
    return value.length > 4 ? `${value.slice(0, 3)}${"•".repeat(value.length - 5)}${value.slice(-2)}` : "•••"
  }
  return normalize(value)
}

function normalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "string") return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value
  if (typeof value === "bigint") return value.toString()
  if (value && typeof value === "object") {
    // Decimal vb.
    const maybe = value as { toJSON?: () => unknown }
    if (typeof maybe.toJSON === "function" && !Array.isArray(value)) return maybe.toJSON()
    const json = JSON.stringify(value)
    return json.length > MAX_STRING ? `${json.slice(0, MAX_STRING)}…` : value
  }
  return value
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))
}

/** Yalnızca düz (ilişki olmayan) alanlar */
function scalarEntries(record: Record<string, unknown>): [string, unknown][] {
  return Object.entries(record).filter(([k, v]) => {
    if (SKIP_FIELDS.has(k)) return false
    if (Array.isArray(v)) return v.every((x) => x === null || typeof x !== "object")
    if (v && typeof v === "object" && !(v instanceof Date) && !("toJSON" in (v as object))) return false
    return true
  })
}

/** Güncelleme farkı: { alan: [önce, sonra] }; değişiklik yoksa null */
export function diffRecords(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined
): Record<string, [unknown, unknown]> | null {
  if (!after) return null
  const out: Record<string, [unknown, unknown]> = {}
  for (const [k, v] of scalarEntries(after)) {
    const prev = before ? before[k] : undefined
    if (before && same(prev, v)) continue
    out[k] = [maskValue(k, prev ?? null), maskValue(k, v)]
  }
  return Object.keys(out).length ? out : null
}

/** Oluşturma / silme kaydı: düz alanlar (maskeli) */
export function snapshotRecord(record: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!record) return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of scalarEntries(record)) {
    if (v === null || v === undefined) continue
    out[k] = maskValue(k, v)
  }
  return out
}

/** Gönderilen veriden (ek okuma olmadan) kayıt */
export function snapshotData(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null
  return snapshotRecord(data as Record<string, unknown>)
}
