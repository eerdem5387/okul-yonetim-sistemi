import type { NextRequest } from "next/server"
import { forbiddenResponse, requireStaff, type GuardResult } from "@/lib/auth/api-guard"
import { getRoleFromDepartment } from "@/lib/auth-utils"
import type { StaffActor } from "@/lib/hr/actor"
import { getEffectivePermissionKeys, isSuperAdmin } from "@/lib/permissions"

/**
 * Okul geneli ders programını okuyabilen modüller. Öğretmen rolündeki biri bunlardan
 * birinde yetkiliyse tüm programı görür (ör. personel sayfasındaki program düzenleyici,
 * kulüp sayfasındaki kulüp programı). Aksi halde yalnızca kendi programını görür.
 */
const SCHOOL_SCHEDULE_READ_MODULES = new Set(["schedules", "staff", "clubs"])

export type ScheduleReader = {
  actor: StaffActor
  /** true → yalnızca kendi dersleri / etütleri / gözetmenlikleri */
  ownOnly: boolean
}

export async function resolveScheduleReader(request: NextRequest): Promise<GuardResult<ScheduleReader>> {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth
  const actor = auth.value

  if (isSuperAdmin(actor.department, actor.staffId)) {
    return { ok: true, value: { actor, ownOnly: false } }
  }
  // Müdür, öğrenci işleri, rehberlik … ana menü rolleri okul programını görür
  if (getRoleFromDepartment(actor.department) !== "teacher") {
    return { ok: true, value: { actor, ownOnly: false } }
  }

  const keys = await getEffectivePermissionKeys(actor.staffId, actor.department)
  const full = keys.some((key) => SCHOOL_SCHEDULE_READ_MODULES.has(key.slice(0, key.indexOf("."))))
  return { ok: true, value: { actor, ownOnly: !full } }
}

/** Okul geneli görünüm (matrisler, çakışma raporları): kendi-programı okuyucusuna kapalı. */
export async function requireSchoolScheduleRead(request: NextRequest): Promise<GuardResult<StaffActor>> {
  const reader = await resolveScheduleReader(request)
  if (!reader.ok) return reader
  if (reader.value.ownOnly) {
    return { ok: false, response: forbiddenResponse("Yalnızca kendi ders programınızı görüntüleyebilirsiniz.") }
  }
  return { ok: true, value: reader.value.actor }
}
