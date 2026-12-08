import type { NextRequest } from "next/server"
import {
  MAX_RANGE_DAYS,
  daysBetween,
  isValidDateStr,
  parseKindFilter,
  type ReportKindFilter,
} from "@/lib/attendance/reports"

export type ReportParams = {
  dateFrom: string
  dateTo: string
  kind: ReportKindFilter
  teacherId: string | null
}

export function parseReportParams(
  request: NextRequest
): { ok: true; params: ReportParams } | { ok: false; error: string } {
  const sp = request.nextUrl.searchParams
  const dateFrom = sp.get("dateFrom")
  const dateTo = sp.get("dateTo")
  if (!isValidDateStr(dateFrom) || !isValidDateStr(dateTo)) {
    return { ok: false, error: "dateFrom ve dateTo zorunludur (YYYY-MM-DD)" }
  }
  if (dateFrom > dateTo) {
    return { ok: false, error: "Başlangıç tarihi bitişten sonra olamaz" }
  }
  if (daysBetween(dateFrom, dateTo) > MAX_RANGE_DAYS) {
    return { ok: false, error: `En fazla ${MAX_RANGE_DAYS} günlük aralık seçilebilir` }
  }
  return {
    ok: true,
    params: {
      dateFrom,
      dateTo,
      kind: parseKindFilter(sp.get("kind")),
      teacherId: sp.get("teacherId") || null,
    },
  }
}
