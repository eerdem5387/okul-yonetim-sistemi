"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatFills, type FillValues } from "@/lib/comms/placeholders"
import { AttachmentList } from "./Attachments"
import { FillInput, TemplateText } from "./TemplateFields"
import { fullName } from "./shared"
import type { ComposeDraft } from "./ComposeNotice"
import { fillsFor, isPerPerson, problemFor, type ComposeContext } from "./compose-fields"

/** Son adım: eksik bilgileri doldur, her kişinin alacağı metni gör */
export function ComposeFinal({ draft, ctx, patch }: {
  draft: ComposeDraft
  ctx: ComposeContext
  patch: (p: Partial<ComposeDraft>) => void
}) {
  const [index, setIndex] = useState(0)
  const { recipients, labels } = ctx
  const current = recipients[Math.min(index, recipients.length - 1)]
  const per = labels.filter((l) => isPerPerson(draft, l, recipients.length))
  const shared = labels.filter((l) => !per.includes(l))
  const broken = recipients.filter((r) => problemFor(draft, ctx, r).length)
  const noData = recipients.filter((r) => problemFor(draft, ctx, r).some((p) => p.auto))

  const setPerson = (id: string, values: FillValues) =>
    patch({ recipientFields: { ...draft.recipientFields, [id]: { ...draft.recipientFields[id], ...values } } })

  const toggle = (label: string) => {
    const next = !isPerPerson(draft, label, recipients.length)
    const first = recipients.map((r) => draft.recipientFields[r.id]?.[label]).find((v) => v?.trim()) ?? ""
    const old = draft.fields[label] ?? ""
    patch({
      perPerson: { ...draft.perPerson, [label]: next },
      // Girilmiş değer kaybolmasın
      ...(next
        ? {
            recipientFields: {
              ...draft.recipientFields,
              ...Object.fromEntries(recipients.map((r) => [r.id, {
                ...draft.recipientFields[r.id],
                [label]: draft.recipientFields[r.id]?.[label] || old,
              }])),
            },
          }
        : { fields: { ...draft.fields, [label]: old || first } }),
    })
  }

  const copyDown = (label: string) => {
    const value = draft.recipientFields[recipients[0].id]?.[label] ?? ""
    patch({
      recipientFields: {
        ...draft.recipientFields,
        ...Object.fromEntries(recipients.map((r) => [r.id, {
          ...draft.recipientFields[r.id],
          [label]: draft.recipientFields[r.id]?.[label]?.trim() ? draft.recipientFields[r.id][label] : value,
        }])),
      },
    })
  }

  if (!current) return <p className="text-sm text-slate-500">Alıcı seçilmedi.</p>
  const auto = ctx.autoOf(current)
  const fills = formatFills(fillsFor(draft, ctx, current))

  return (
    <div className={`mx-auto grid gap-5 ${labels.length ? "max-w-6xl lg:grid-cols-2" : "max-w-2xl"}`}>
      {labels.length ? (
        <section className="min-w-0 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Bilgileri doldurun</h2>
          {labels.map((l) => (
            <div key={l} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-800">{l}</span>
                {recipients.length > 1 ? (
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="group" aria-label={`${l} kapsamı`}>
                    {[false, true].map((p) => (
                      <button key={String(p)} type="button" aria-pressed={per.includes(l) === p} onClick={() => per.includes(l) !== p && toggle(l)}
                        className={`rounded-md px-2 py-1 ${per.includes(l) === p ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                        {p ? "Kişiye göre farklı" : "Herkese aynı"}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {shared.includes(l) ? (
                <FillInput label={l} value={draft.fields[l] ?? ""} onChange={(v) => patch({ fields: { ...draft.fields, [l]: v } })} />
              ) : null}
            </div>
          ))}
          {per.length ? (
            <div className="max-h-[26rem] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Kişi</th>
                    {per.map((l) => (
                      <th key={l} className="min-w-[10rem] px-2 py-2">
                        {l}
                        <button type="button" onClick={() => copyDown(l)} className="mt-0.5 flex items-center gap-1 font-normal text-blue-700 hover:underline">
                          <Copy className="h-3 w-3" /> İlk satırı boşlara kopyala
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recipients.map((r, i) => (
                    <tr key={r.id} onFocus={() => setIndex(i)} className={current.id === r.id ? "bg-blue-50" : ""}>
                      <td className="px-3 py-2">
                        <button type="button" className="text-left font-medium" onClick={() => setIndex(i)}>{fullName(r)}</button>
                      </td>
                      {per.map((l) => (
                        <td key={l} className="px-2 py-1.5">
                          <FillInput compact label={`${l}`} value={draft.recipientFields[r.id]?.[l] ?? ""} onChange={(v) => setPerson(r.id, { [l]: v })} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-base font-semibold text-slate-900">{fullName(current)} bunu görecek</h2>
          {recipients.length > 1 ? (
            <div className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
              <button type="button" aria-label="Önceki kişi" className="rounded-full p-1.5 hover:bg-slate-100" onClick={() => setIndex((index - 1 + recipients.length) % recipients.length)}><ChevronLeft className="h-4 w-4" /></button>
              {Math.min(index, recipients.length - 1) + 1} / {recipients.length}
              <button type="button" aria-label="Sonraki kişi" className="rounded-full p-1.5 hover:bg-slate-100" onClick={() => setIndex((index + 1) % recipients.length)}><ChevronRight className="h-4 w-4" /></button>
            </div>
          ) : null}
        </div>
        <div className="break-words rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-xl font-semibold text-slate-900"><TemplateText text={draft.subject} scope="notice" auto={auto} fills={fills} /></h3>
          <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-800"><TemplateText text={draft.body} scope="notice" auto={auto} fills={fills} /></div>
          <AttachmentList files={draft.attachments} className="mt-4" />
        </div>
        {broken.length ? (
          <div role="status" className="space-y-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p><b>{broken.length} kişide eksik bilgi var.</b> Tamamlanmadan gönderilemez.</p>
            <p>
              {fullName(broken[0])}: {problemFor(draft, ctx, broken[0]).map((p) => p.label).join(", ")}{" "}
              <button type="button" className="font-semibold underline" onClick={() => setIndex(recipients.indexOf(broken[0]))}>Göster</button>
            </p>
            {noData.length && noData.length < recipients.length ? (
              <Button size="sm" variant="outline" onClick={() => {
                const out = new Set(noData.map((r) => r.id))
                patch({ allStaff: false, departments: [], recipientIds: recipients.filter((r) => !out.has(r.id)).map((r) => r.id) })
                setIndex(0)
              }}>
                Bilgisi kayıtlı olmayan {noData.length} kişiyi çıkar
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            Hazır: {recipients.length} kişiye kişisel metin ve telefon bildirimi gidecek.{draft.attachments.length ? ` ${draft.attachments.length} dosya e-postaya da eklenecek.` : ""}
          </p>
        )}
      </section>
    </div>
  )
}
