/** Cüzdan işlemlerinin beklenen hataları: kod istemci için, mesaj kullanıcıya gösterilir. */
export type WalletErrorCode =
  | "INVALID_AMOUNT"
  | "AMOUNT_TOO_LARGE"
  | "INSUFFICIENT_BALANCE"
  | "DAILY_LIMIT"
  | "SALE_POINT_DAILY_LIMIT"
  | "EMPTY_CART"
  | "INVALID_ITEM"
  | "PRODUCT_NOT_FOUND"
  | "CARD_NOT_FOUND"
  | "CARD_BLOCKED"
  | "INVALID_CARD_UID"
  | "WALLET_NOT_FOUND"
  | "WALLET_INACTIVE"
  | "STUDENT_NOT_FOUND"
  | "SALE_POINT_NOT_FOUND"
  | "DOCUMENT_REQUIRED"
  | "NOTE_REQUIRED"
  | "REASON_REQUIRED"
  | "DUPLICATE_DOCUMENT"
  | "INVALID_CHANNEL"
  | "TOPUP_NOT_FOUND"
  | "INVALID_STATUS"
  | "SAME_PERSON"
  | "VOID_WINDOW_PASSED"
  | "CASH_SESSION_CLOSED"
  | "VPOS_NOT_SUPPORTED"
  | "VPOS_NOT_CONFIGURED"
  | "VPOS_BANK_ERROR"
  | "AMOUNT_TOO_SMALL"
  | "TOO_MANY_PENDING"
  | "SALE_NOT_FOUND"
  | "NOT_SIBLINGS"
  | "SAME_WALLET"
  | "OPENING_EXISTS"
  | "INVALID_KEY"

export class WalletError extends Error {
  readonly code: WalletErrorCode
  readonly details?: Record<string, unknown>

  constructor(code: WalletErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = "WalletError"
    this.code = code
    this.details = details
  }
}

export function isWalletError(error: unknown): error is WalletError {
  return error instanceof WalletError
}
