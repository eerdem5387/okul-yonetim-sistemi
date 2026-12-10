import { NextRequest, NextResponse } from "next/server"
import { requireExamScan } from "@/lib/exams/auth"
import { ScanAssignConflictError, assignScanItem } from "@/lib/exams/import-batch"

export const maxDuration = 60

/**
 * PATCH { studentId, force? } — eşleşmeyen / yanlış eşleşen kağıdı elle bir öğrenciye bağlar ve puanlar.
 * Öğrencinin başka kağıttan sonucu varsa 409 + needsConfirm döner; onaylanırsa force: true ile tekrar gönderilir.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; batchId: string; itemId: string }> }
) {
  const { id: examId, itemId } = await context.params
  const actor = await requireExamScan(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as { studentId?: string; force?: boolean }
  if (!body.studentId) return NextResponse.json({ error: "Öğrenci seçilmedi" }, { status: 400 })
  try {
    await assignScanItem(examId, itemId, body.studentId, actor.staffId, { force: body.force === true })
    return NextResponse.json({ success: true })
  } catch (e) {
    if (e instanceof ScanAssignConflictError) {
      return NextResponse.json({ error: e.message, needsConfirm: true }, { status: 409 })
    }
    return NextResponse.json({ error: e instanceof Error ? e.message : "Eşleştirme yapılamadı" }, { status: 409 })
  }
}
