import type { FeeQuote, FeeQuoteKey } from "@/lib/students/fee-quote"

/** Kayıt yenileme sözleşmesinde velinin seçtiği ödeme şekli; öğrenci ücreti buna göre profildeki tutardan gelir */
export const PAYMENT_METHODS = [
  { value: "Havale", feeKey: "feeTransfer" },
  { value: "Kredi Kartı", feeKey: "feeCreditCard" },
] as const satisfies readonly { value: string; feeKey: FeeQuoteKey }[]

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"]

export function parsePaymentMethod(value: unknown): PaymentMethod | null {
  return PAYMENT_METHODS.find((m) => m.value === value)?.value ?? null
}

export function feeForMethod(fees: Partial<FeeQuote> | null | undefined, method: PaymentMethod): string | null {
  const key = PAYMENT_METHODS.find((m) => m.value === method)!.feeKey
  return fees?.[key] || null
}

const isCardPlan = (plan: string) => plan.toLocaleUpperCase("tr-TR").includes("KREDİ KART")

/** Ödeme planı, seçilen ödeme şekliyle çelişiyor mu? Şekil seçilmemişse (eski sözleşme) hiçbiri çelişmez. */
const conflicts = (plan: string, method: PaymentMethod | null) =>
  (method === "Havale" && isCardPlan(plan)) || (method === "Kredi Kartı" && plan === "Havale")

/** Havale seçilince kredi kartı taksitleri listelenmez */
export function plansForMethod(plans: readonly string[], method: PaymentMethod | null): string[] {
  return plans.filter((p) => !conflicts(p, method))
}

/** Ödeme şekli değişince uygun olmayan plan bırakılır */
export function planAfterMethodChange(plan: string, method: PaymentMethod): string {
  return conflicts(plan, method) ? "" : plan
}
