import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { WalletError } from "./errors"
import { normalizeBarcode, VAT_RATES } from "./catalog-rules"
import { fromKurus, toKurus } from "./money"

export { normalizeBarcode }

/** Alan bazında ürün ve kategori tanımları (web ekranı ve kasa aynı kuralları kullanır) */

function isUnique(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

export async function listCatalog(salePointId: string, includeInactive = true) {
  const [categories, products] = await Promise.all([
    prisma.productCategory.findMany({
      where: { salePointId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { products: true } } },
    }),
    prisma.product.findMany({
      where: { salePointId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ])
  return {
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      vatRate: Number(c.vatRate),
      sortOrder: c.sortOrder,
      isActive: c.isActive,
      productCount: c._count.products,
    })),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      priceKurus: toKurus(p.price),
      barcode: p.barcode,
      isActive: p.isActive,
      sortOrder: p.sortOrder,
    })),
  }
}

export type ProductInput = {
  salePointId: string
  name: string
  priceKurus: number
  categoryId: string | null
  barcode: string | null
  isActive?: boolean
  sortOrder?: number
  createdById?: string | null
}

async function assertCategory(salePointId: string, categoryId: string | null) {
  if (!categoryId) return
  const cat = await prisma.productCategory.findUnique({ where: { id: categoryId }, select: { salePointId: true } })
  if (!cat || cat.salePointId !== salePointId) throw new WalletError("INVALID_ITEM", "Kategori bu alana ait değil.")
}

function assertProductFields(input: { name: string; priceKurus: number }) {
  if (!input.name.trim()) throw new WalletError("INVALID_ITEM", "Ürün adı zorunlu.")
  if (!Number.isSafeInteger(input.priceKurus) || input.priceKurus < 0) throw new WalletError("INVALID_AMOUNT", "Fiyat geçersiz.")
}

export async function createProduct(input: ProductInput) {
  assertProductFields(input)
  const sp = await prisma.salePoint.findUnique({ where: { id: input.salePointId }, select: { id: true } })
  if (!sp) throw new WalletError("SALE_POINT_NOT_FOUND", "Satış alanı bulunamadı.")
  await assertCategory(input.salePointId, input.categoryId)
  try {
    return await prisma.product.create({
      data: {
        salePointId: input.salePointId,
        name: input.name.trim().slice(0, 120),
        price: fromKurus(input.priceKurus),
        categoryId: input.categoryId,
        barcode: normalizeBarcode(input.barcode),
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
        createdById: input.createdById ?? null,
      },
    })
  } catch (error) {
    if (isUnique(error)) throw new WalletError("INVALID_ITEM", "Bu barkod bu alanda başka bir ürüne tanımlı.")
    throw error
  }
}

export async function updateProduct(
  id: string,
  patch: Partial<Omit<ProductInput, "salePointId" | "createdById">>
) {
  const current = await prisma.product.findUnique({ where: { id } })
  if (!current) throw new WalletError("PRODUCT_NOT_FOUND", "Ürün bulunamadı.")
  const data: Prisma.ProductUncheckedUpdateInput = {}
  if (patch.name !== undefined) {
    if (!patch.name.trim()) throw new WalletError("INVALID_ITEM", "Ürün adı zorunlu.")
    data.name = patch.name.trim().slice(0, 120)
  }
  if (patch.priceKurus !== undefined) {
    assertProductFields({ name: "x", priceKurus: patch.priceKurus })
    data.price = fromKurus(patch.priceKurus)
  }
  if (patch.categoryId !== undefined) {
    await assertCategory(current.salePointId, patch.categoryId)
    data.categoryId = patch.categoryId
  }
  if (patch.barcode !== undefined) data.barcode = normalizeBarcode(patch.barcode)
  if (patch.isActive !== undefined) data.isActive = patch.isActive
  if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder
  try {
    return await prisma.product.update({ where: { id }, data })
  } catch (error) {
    if (isUnique(error)) throw new WalletError("INVALID_ITEM", "Bu barkod bu alanda başka bir ürüne tanımlı.")
    throw error
  }
}

/** Satışı olmuş ürün silinmez, satıştan kaldırılır (geçmiş satış satırları ürüne bağlı kalır) */
export async function deleteProduct(id: string): Promise<"deleted" | "deactivated"> {
  const used = await prisma.saleItem.count({ where: { productId: id } })
  if (used > 0) {
    await prisma.product.update({ where: { id }, data: { isActive: false } })
    return "deactivated"
  }
  await prisma.product.delete({ where: { id } })
  return "deleted"
}

export async function saveCategory(input: {
  id?: string
  salePointId?: string
  name?: string
  vatRate?: number
  isActive?: boolean
  sortOrder?: number
}) {
  if (input.vatRate !== undefined && !(VAT_RATES as readonly number[]).includes(input.vatRate)) {
    throw new WalletError("INVALID_ITEM", "KDV oranı 0, 1, 10 veya 20 olmalı.")
  }
  const name = input.name?.trim().slice(0, 80)
  if (input.name !== undefined && !name) throw new WalletError("INVALID_ITEM", "Kategori adı zorunlu.")
  try {
    if (input.id) {
      return await prisma.productCategory.update({
        where: { id: input.id },
        data: {
          ...(name ? { name } : {}),
          ...(input.vatRate !== undefined ? { vatRate: String(input.vatRate) } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      })
    }
    if (!input.salePointId || !name) throw new WalletError("INVALID_ITEM", "Alan ve kategori adı zorunlu.")
    return await prisma.productCategory.create({
      data: { salePointId: input.salePointId, name, vatRate: String(input.vatRate ?? 0), sortOrder: input.sortOrder ?? 0 },
    })
  } catch (error) {
    if (isUnique(error)) throw new WalletError("INVALID_ITEM", "Bu alanda aynı adlı kategori var.")
    throw error
  }
}
