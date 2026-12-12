"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Plus, ScanBarcode } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { notify } from "@/lib/notify"
import { parseAmountInput } from "@/lib/wallet/money"
import { api, errorMessage, Field, formatTL, inputClass, StatusPill, WalletShell, type SalePointDto } from "../shared"

type Category = { id: string; name: string; vatRate: number; isActive: boolean; productCount: number }
type Product = { id: string; name: string; categoryId: string | null; priceKurus: number; barcode: string | null; isActive: boolean }
type Editing = { product: Product | null; barcode?: string }

const VAT_RATES = [0, 1, 10, 20]

export default function UrunlerPage() {
  return (
    <WalletShell
      title="Ürünler"
      description="Kantin, kafeterya ve oyun salonunun ürün ve fiyatları. Kasada da aynı liste kullanılır; barkod tabancasıyla da ürün tanımlanabilir."
    >
      {({ overview, can }) => (
        <Catalog
          salePoints={overview.salePoints}
          canCreate={can("wallet_products.create")}
          canEdit={can("wallet_products.edit")}
          canDelete={can("wallet_products.delete")}
        />
      )}
    </WalletShell>
  )
}

function Catalog({
  salePoints,
  canCreate,
  canEdit,
  canDelete,
}: {
  salePoints: SalePointDto[]
  canCreate: boolean
  canEdit: boolean
  canDelete: boolean
}) {
  const [salePointId, setSalePointId] = useState(salePoints[0]?.id ?? "")
  const [data, setData] = useState<{ categories: Category[]; products: Product[] } | null>(null)
  const [query, setQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [showPassive, setShowPassive] = useState(false)

  const load = useCallback(async () => {
    if (!salePointId) return
    try {
      setData(await api(`/api/wallet/products?salePointId=${salePointId}`))
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }, [salePointId])
  useEffect(() => {
    setData(null)
    void load()
  }, [load])

  const categories = useMemo(() => data?.categories ?? [], [data])
  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const products = useMemo(() => {
    const q = query.toLocaleLowerCase("tr").trim()
    return (data?.products ?? []).filter((p) => {
      if (!showPassive && !p.isActive) return false
      if (categoryFilter !== "all" && (categoryFilter === "none" ? p.categoryId : p.categoryId !== categoryFilter)) return false
      if (!q) return true
      return p.name.toLocaleLowerCase("tr").includes(q) || (p.barcode ?? "").includes(q)
    })
  }, [data, query, categoryFilter, showPassive])

  /** Arama kutusunda barkod okutup Enter: ürün varsa düzenle, yoksa yeni ürün */
  const onSearchEnter = () => {
    const code = query.trim()
    if (!code || !/^[0-9A-Za-z\-.]{3,64}$/.test(code)) return
    const found = data?.products.find((p) => p.barcode === code)
    if (found) {
      if (canEdit) setEditing({ product: found })
    } else if (canCreate) {
      setEditing({ product: null, barcode: code })
    }
    setQuery("")
  }

  const addCategory = async () => {
    const name = window.prompt("Kategori adı (ör. İçecek, Atıştırmalık, Oyun):")
    if (!name?.trim()) return
    const vatText = window.prompt("KDV oranı (0, 1, 10 veya 20):", "10")
    const vatRate = Number(vatText)
    if (!VAT_RATES.includes(vatRate)) {
      notify("KDV oranı 0, 1, 10 veya 20 olmalı.", "error")
      return
    }
    try {
      await api("/api/wallet/categories", { method: "POST", body: { salePointId, name, vatRate } })
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }

  const editCategory = async (c: Category) => {
    const vatText = window.prompt(`“${c.name}” KDV oranı (0, 1, 10 veya 20):`, String(c.vatRate))
    if (vatText === null) return
    const vatRate = Number(vatText)
    if (!VAT_RATES.includes(vatRate)) {
      notify("KDV oranı 0, 1, 10 veya 20 olmalı.", "error")
      return
    }
    try {
      await api(`/api/wallet/categories/${c.id}`, { method: "PATCH", body: { vatRate } })
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {salePoints.map((sp) => (
          <button
            key={sp.id}
            onClick={() => setSalePointId(sp.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${sp.id === salePointId ? "bg-blue-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}
          >
            {sp.name}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="text-sm text-slate-500">Yükleniyor…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">Kategoriler</h3>
              {canCreate ? (
                <button className="text-sm text-blue-700 hover:underline" onClick={() => void addCategory()}>
                  Ekle
                </button>
              ) : null}
            </div>
            <ul className="mt-3 space-y-1 text-sm">
              {[{ id: "all", label: "Tümü" }, ...categories.map((c) => ({ id: c.id, label: c.name })), { id: "none", label: "Kategorisiz" }].map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => setCategoryFilter(c.id)}
                    className={`flex-1 rounded px-2 py-1 text-left ${categoryFilter === c.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}
                  >
                    {c.label}
                  </button>
                  {catName.get(c.id) ? (
                    <button
                      className="text-xs text-slate-500 hover:underline disabled:no-underline"
                      disabled={!canEdit}
                      onClick={() => void editCategory(catName.get(c.id)!)}
                      title="KDV oranını değiştir"
                    >
                      KDV %{catName.get(c.id)!.vatRate}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 lg:col-span-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px] flex-1">
                <ScanBarcode className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  className={`${inputClass} pl-9`}
                  placeholder="Ürün adı ara veya barkod okut"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      onSearchEnter()
                    }
                  }}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={showPassive} onChange={(e) => setShowPassive(e.target.checked)} /> Satıştan kaldırılanlar
              </label>
              {canCreate ? (
                <Button size="sm" onClick={() => setEditing({ product: null })}>
                  <Plus className="mr-1 h-4 w-4" /> Ürün ekle
                </Button>
              ) : null}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Ürün</th>
                    <th className="px-3 py-2 font-medium">Kategori</th>
                    <th className="px-3 py-2 font-medium">Barkod</th>
                    <th className="px-3 py-2 text-right font-medium">Fiyat</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        {p.name} {!p.isActive ? <StatusPill tone="slate">Satışta değil</StatusPill> : null}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{p.categoryId ? catName.get(p.categoryId)?.name : "—"}</td>
                      <td className="px-3 py-2 font-mono text-slate-600">{p.barcode ?? ""}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatTL(p.priceKurus)}</td>
                      <td className="px-3 py-2 text-right">
                        {canEdit ? (
                          <button className="text-xs text-blue-700 hover:underline" onClick={() => setEditing({ product: p })}>
                            Düzenle
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {products.length === 0 ? <p className="px-3 py-6 text-center text-sm text-slate-500">Ürün yok.</p> : null}
            </div>
          </div>
        </div>
      )}

      {editing ? (
        <ProductDialog
          salePointId={salePointId}
          categories={categories.filter((c) => c.isActive)}
          editing={editing}
          canDelete={canDelete}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      ) : null}
    </div>
  )
}

function ProductDialog({
  salePointId,
  categories,
  editing,
  canDelete,
  onClose,
  onSaved,
}: {
  salePointId: string
  categories: Category[]
  editing: Editing
  canDelete: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const p = editing.product
  const [name, setName] = useState(p?.name ?? "")
  const [price, setPrice] = useState(p ? (p.priceKurus / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 }) : "")
  const [categoryId, setCategoryId] = useState(p?.categoryId ?? categories[0]?.id ?? "")
  const [barcode, setBarcode] = useState(p?.barcode ?? editing.barcode ?? "")
  const [isActive, setIsActive] = useState(p?.isActive ?? true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const priceKurus = parseAmountInput(price)

  const save = async () => {
    if (priceKurus === null) {
      setError("Fiyat geçersiz.")
      return
    }
    setBusy(true)
    setError(null)
    const body = { name, price: (priceKurus / 100).toFixed(2), categoryId: categoryId || null, barcode: barcode || null, isActive }
    try {
      if (p) await api(`/api/wallet/products/${p.id}`, { method: "PATCH", body })
      else await api("/api/wallet/products", { method: "POST", body: { ...body, salePointId } })
      notify("Ürün kaydedildi.", "success")
      await onSaved()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!p || !window.confirm(`“${p.name}” silinsin mi? Satışı olmuş ürün silinmez, satıştan kaldırılır.`)) return
    setBusy(true)
    try {
      const r = await api<{ result: string }>(`/api/wallet/products/${p.id}`, { method: "DELETE" })
      notify(r.result === "deleted" ? "Ürün silindi." : "Ürünün satış geçmişi olduğu için satıştan kaldırıldı.", "success")
      await onSaved()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeOnEscape className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{p ? "Ürünü düzenle" : "Yeni ürün"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Field label="Barkod" hint="İmleç bu kutudayken tabancayla okutun. Barkodsuz ürün için boş bırakın.">
            <input
              className={`${inputClass} font-mono`}
              autoFocus={!editing.barcode && !p}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                // Tabanca okuduktan sonra Enter gönderir: formu göndermesin, ada geçsin
                if (e.key === "Enter") {
                  e.preventDefault()
                  nameRef.current?.focus()
                }
              }}
            />
          </Field>
          <Field label="Ürün adı">
            <input ref={nameRef} className={inputClass} autoFocus={!!editing.barcode} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fiyat (₺)">
              <input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <Field label="Kategori">
              <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Kategorisiz (KDV %0)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (KDV %{c.vatRate})
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {p ? (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Satışta
            </label>
          ) : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
        <DialogFooter>
          {p && canDelete ? (
            <Button variant="outline" className="mr-auto text-red-700" onClick={() => void remove()} disabled={busy}>
              Sil
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={() => void save()} disabled={busy || !name.trim() || priceKurus === null}>
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
