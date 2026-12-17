"use client"

import type { SayfaIcerigi } from "@/lib/optik-baski/isaretler"
import { baloncukMerkezi } from "@/lib/optik-baski/isaretler"
import type { OptikSablon } from "@/lib/optik-baski/tipler"

const PT_MM = 25.4 / 72

/** Taranmış formun üzerinde basılacak işaretleri gösterir (mm koordinatlı SVG). */
export function FormOnizleme({
  sablon,
  icerik,
  alanlariGoster,
  kapali,
}: {
  sablon: OptikSablon
  icerik?: SayfaIcerigi
  alanlariGoster?: boolean
  kapali?: ReadonlySet<string>
}) {
  const w = sablon.kagitGenislikMm
  const h = sablon.kagitYukseklikMm
  const e = sablon.taramaEgimi ?? 0
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white border rounded shadow-sm" role="img" aria-label={`${sablon.ad} önizleme`}>
      {sablon.taramaUrl && (
        <image href={sablon.taramaUrl} x={0} y={0} width={w} height={h} transform={`matrix(1 0 ${-e} 1 0 0)`} preserveAspectRatio="none" />
      )}
      {alanlariGoster &&
        sablon.alanlar.map((a) => {
          if (a.tur === "metin") {
            return (
              <rect
                key={a.id}
                x={a.konum.x}
                y={a.konum.y - a.punto * PT_MM}
                width={a.genislikMm}
                height={a.punto * PT_MM * 1.25}
                fill="none"
                stroke={kapali?.has(a.id) ? "#9ca3af" : "#2563eb"}
                strokeWidth={0.25}
                strokeDasharray="1 0.6"
              />
            )
          }
          const n = Array.from(a.secenekler).length
          const daireler = []
          for (let k = 0; k < a.karakterSayisi; k++)
            for (let s = 0; s < n; s++) {
              const m = baloncukMerkezi(a, k, s)
              daireler.push(
                <circle key={`${a.id}-${k}-${s}`} cx={m.x} cy={m.y} r={a.capMm / 2} fill="none" stroke={kapali?.has(a.id) ? "#9ca3af" : "#2563eb"} strokeWidth={0.22} />
              )
            }
          return <g key={a.id}>{daireler}</g>
        })}
      {icerik?.daireler.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#111" />)}
      {icerik?.yazilar.map((y, i) => {
        const boyut = y.punto * PT_MM
        const tahmini = y.metin.length * boyut * 0.56
        return (
          <text
            key={i}
            x={y.x}
            y={y.y}
            fontSize={boyut}
            fontFamily="Inter, Arial, sans-serif"
            fontWeight={500}
            fill="#111"
            {...(tahmini > y.genislikMm ? { textLength: y.genislikMm, lengthAdjust: "spacingAndGlyphs" } : {})}
          >
            {y.metin}
          </text>
        )
      })}
    </svg>
  )
}
