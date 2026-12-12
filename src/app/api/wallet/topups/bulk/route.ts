import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  BULK_COMMIT_CHUNK,
  BULK_MAX_ROWS,
  markDuplicateDocuments,
  parseBulkRow,
  type BulkRowInput,
  type ParsedBulkRow,
} from "@/lib/wallet/bulk"
import { isCashSessionClosed } from "@/lib/wallet/cash"
import { istanbulDay } from "@/lib/wallet/day"
import { isWalletError } from "@/lib/wallet/errors"
import { jsonError, readJson, str, walletGuard } from "@/lib/wallet/http"
import { createManualTopUp } from "@/lib/wallet/service"
import { notifyTopUp } from "@/lib/wallet/notify"
import { getWalletSettings } from "@/lib/wallet/settings"

type Body = { mode: "preview" | "commit"; batchId: string; rows: BulkRowInput[] }

type CheckedRow = ParsedBulkRow & { studentId: string | null; studentName: string | null; needsApproval: boolean }

/**
 * Excel ile toplu yükleme.
 *  preview → her satır için öğrenci eşleşmesi ve hatalar (hiçbir şey yazılmaz)
 *  commit  → hatasız satırları yükler. İstemci satırları BULK_COMMIT_CHUNK'lık parçalarla gönderir;
 *            anahtar `${batchId}:${satır}` olduğundan aynı parça tekrar gönderilirse çift yükleme olmaz.
 */
export async function POST(request: NextRequest) {
  const body = await readJson<Body>(request)
  const commit = body.mode === "commit"
  const auth = await walletGuard(request, "wallet", "create", { write: commit })
  if (!auth.ok) return auth.response
  const batchId = str(body.batchId, 64)
  if (!batchId) return jsonError("Dosya kimliği eksik.", 400)
  const input = Array.isArray(body.rows) ? body.rows : []
  if (!input.length) return jsonError("Dosyada satır yok.", 400)
  if (input.length > (commit ? BULK_COMMIT_CHUNK : BULK_MAX_ROWS)) {
    return jsonError(`Tek seferde en fazla ${commit ? BULK_COMMIT_CHUNK : BULK_MAX_ROWS} satır.`, 400)
  }

  const parsed = input.map((row, i) => parseBulkRow({ ...row, index: typeof row.index === "number" ? row.index : i }))
  if (!commit) markDuplicateDocuments(parsed)

  const [students, settings, canApprove, cashClosed] = await Promise.all([
    prisma.student.findMany({
      where: { tcNumber: { in: [...new Set(parsed.map((r) => r.tc).filter((tc) => tc.length === 11))] } },
      select: { id: true, tcNumber: true, firstName: true, lastName: true, wallet: { select: { status: true } } },
    }),
    getWalletSettings(),
    auth.staff.can("wallet", "approve"),
    isCashSessionClosed(auth.staff.staffId, istanbulDay(new Date()).key),
  ])
  const byTc = new Map(students.map((s) => [s.tcNumber, s]))

  // Daha önce sistemde kullanılmış belge numaraları (bu dosyanın kendi satırları hariç)
  const docs = parsed.filter((r) => r.documentNo && r.channel)
  const usedDocs = docs.length
    ? await prisma.topUp.findMany({
        where: {
          documentNo: { in: docs.map((r) => r.documentNo!) },
          status: { in: ["COMPLETED", "AWAITING_APPROVAL", "PENDING"] },
          NOT: { batchId },
        },
        select: { channel: true, documentNo: true, receiptNo: true },
      })
    : []
  const usedKey = new Map(usedDocs.map((d) => [`${d.channel}:${d.documentNo}`, d.receiptNo]))

  const checked: CheckedRow[] = parsed.map((row) => {
    const student = byTc.get(row.tc)
    const errors = [...row.errors]
    if (row.tc.length === 11 && !student) errors.push("Bu TC ile okulda öğrenci yok")
    if (student?.wallet && student.wallet.status !== "ACTIVE") errors.push("Öğrencinin cüzdanı dondurulmuş veya kapalı")
    if (row.channel === "CASH" && cashClosed) errors.push("Bugünün nakit kapanışı yapıldı")
    if (row.amountKurus !== null && row.amountKurus > settings.manualTopUpMaxKurus) errors.push("Tutar tek yükleme sınırının üstünde")
    const used = row.documentNo && row.channel ? usedKey.get(`${row.channel}:${row.documentNo}`) : undefined
    if (used !== undefined) errors.push(`Bu belge no ile daha önce yükleme yapılmış (makbuz ${used})`)
    return {
      ...row,
      errors,
      studentId: student?.id ?? null,
      studentName: student ? `${student.firstName} ${student.lastName}` : null,
      needsApproval: row.amountKurus !== null && row.amountKurus > settings.approvalThresholdKurus && !canApprove,
    }
  })

  if (!commit) {
    return NextResponse.json({ rows: checked.map(rowDto), approvalThresholdKurus: settings.approvalThresholdKurus })
  }

  const results: { index: number; ok: boolean; error?: string; receiptNo?: number; status?: string; duplicate?: boolean }[] = []
  for (const row of checked) {
    if (row.errors.length || !row.studentId || row.amountKurus === null || !row.channel) {
      results.push({ index: row.index, ok: false, error: row.errors.join("; ") || "Satır geçersiz" })
      continue
    }
    try {
      const r = await createManualTopUp({
        studentId: row.studentId,
        amountKurus: row.amountKurus,
        channel: row.channel,
        documentNo: row.documentNo,
        transactionDate: row.transactionDate,
        note: row.note,
        batchId,
        idempotencyKey: `${batchId}:${row.index}`,
        actor: auth.staff.actor,
        canApprove,
        settings,
      })
      if (!r.duplicate) notifyTopUp(r.topUp, r.balanceKurus)
      results.push({ index: row.index, ok: true, receiptNo: r.topUp.receiptNo, status: r.topUp.status, duplicate: r.duplicate })
    } catch (error) {
      if (!isWalletError(error)) console.error("[wallet] bulk row", error)
      results.push({ index: row.index, ok: false, error: isWalletError(error) ? error.message : "Beklenmeyen hata" })
    }
  }
  return NextResponse.json({ results })
}

function rowDto(row: CheckedRow) {
  return {
    index: row.index,
    tc: row.tc,
    studentName: row.studentName,
    amountKurus: row.amountKurus,
    channel: row.channel,
    documentNo: row.documentNo,
    transactionDate: row.transactionDate,
    note: row.note,
    needsApproval: row.needsApproval,
    errors: row.errors,
  }
}
