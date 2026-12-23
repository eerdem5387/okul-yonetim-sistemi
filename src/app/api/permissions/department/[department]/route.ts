import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSuperAdmin } from "@/lib/permissions"
import {
  isBulkAssignableDepartment,
  bulkDepartmentLabel,
  type BulkAssignableDepartment,
} from "@/lib/permissions/bulk"
import { applyPermissionChanges, buildPermissionMatrix, commonPermissionMatrix, emptyPermissionMatrix } from "@/lib/permissions/matrix"
import { replaceStaffPermissions } from "@/lib/permissions/persist"
import { departmentDefaultKeys } from "@/lib/permissions/defaults"

type RouteContext = { params: Promise<{ department: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  const admin = await requireSuperAdmin(request)
  if (!admin) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  const { department: deptParam } = await context.params
  if (!isBulkAssignableDepartment(deptParam)) {
    return NextResponse.json({ error: "Geçersiz departman" }, { status: 400 })
  }

  const department = deptParam as BulkAssignableDepartment
  const template = request.nextUrl.searchParams.get("template") ?? "empty"

  const staffList = await prisma.staff.findMany({
    where: { department, isActive: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      permissions: { select: { module: true, action: true, granted: true } },
    },
  })

  const defaults = departmentDefaultKeys(department)
  let matrix = emptyPermissionMatrix(defaults)
  if (template === "current") {
    matrix = commonPermissionMatrix(staffList.map((s) => buildPermissionMatrix(s.permissions, defaults)))
  } else if (template === "first" && staffList.length > 0) {
    matrix = buildPermissionMatrix(staffList[0].permissions, defaults)
  }

  return NextResponse.json({
    department,
    label: bulkDepartmentLabel(department),
    staffCount: staffList.length,
    staff: staffList.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
    })),
    matrix,
  })
}

/** `{ changes }` yalnızca değişen yetkileri uygular; `{ entries }` herkesin yetkisini baştan yazar. */
export async function PUT(request: NextRequest, context: RouteContext) {
  const admin = await requireSuperAdmin(request)
  if (!admin) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  const { department: deptParam } = await context.params
  if (!isBulkAssignableDepartment(deptParam)) {
    return NextResponse.json({ error: "Geçersiz departman" }, { status: 400 })
  }

  const department = deptParam as BulkAssignableDepartment
  const body = await request.json().catch(() => null)
  const changes = Array.isArray(body?.changes) ? body.changes : null
  const entries = Array.isArray(body?.entries) ? body.entries : null
  // İkisi de yoksa boş liste sayılmaz; yoksa herkesin yetkisi silinirdi
  if (!changes && !entries) {
    return NextResponse.json({ error: "entries ya da changes dizisi gerekli" }, { status: 400 })
  }

  const staffList = await prisma.staff.findMany({
    where: { department, isActive: true },
    select: { id: true, permissions: { select: { module: true, action: true, granted: true } } },
  })

  if (staffList.length === 0) {
    return NextResponse.json(
      { error: "Bu departmanda aktif personel bulunamadı" },
      { status: 404 }
    )
  }

  const defaults = departmentDefaultKeys(department)
  await prisma.$transaction(
    async (tx) => {
      for (const s of staffList) {
        const next = changes ? applyPermissionChanges(buildPermissionMatrix(s.permissions, defaults), changes) : entries
        await replaceStaffPermissions(tx, s.id, next, department)
      }
    },
    { timeout: 30_000 }
  )

  return NextResponse.json({
    success: true,
    department,
    label: bulkDepartmentLabel(department),
    updatedCount: staffList.length,
  })
}
