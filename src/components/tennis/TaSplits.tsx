// Splits Tennis Abstract sous le calculateur : pour chaque joueur, les lignes qui comptent pour ce match
// (surface choisie, bilan contre la main de l'adversaire, contre le top 10 si l'adversaire en fait partie).
import { useState } from 'react'
import type { Surface } from '@/lib/tennis'
import { useTaPlayer, taUrl, type TaPlayer } from '@/lib/tennisAbstract'

const SURFACE_ROW: Record<Surface, { row: string; label: string }> = {
  dur: { row: 'Hard', label: 'Dur' }, terre: { row: 'Clay', label: 'Terre' }, gazon: { row: 'Grass', label: 'Gazon' },
}
// Colonnes retenues (Tennis Abstract → libellé, info-bulle)
const COLS: [string, string, string][] = [
  ['M', 'Matchs', 'Matchs joués'],
  ['Win%', 'Vict.', 'Pourcentage de matchs gagnés'],
  ['TB%', 'TB', 'Tie-breaks gagnés'],
  ['Hld%', 'Tenus', 'Jeux de service tenus'],
  ['Brk%', 'Breaks', 'Jeux de retour gagnés (breaks)'],
  ['SPW', 'Pts serv.', 'Points gagnés au service'],
  ['RPW', 'Pts ret.', 'Points gagnés au retour'],
  ['DR', 'DR', 'Dominance ratio : % de points gagnés au retour ÷ % de points perdus au service'],
]

const handLabel = (h: string | null) => (h === 'L' ? 'gaucher' : h === 'R' ? 'droitier' : null)

function rowsFor(p: TaPlayer, opp: TaPlayer | undefined, surface: Surface, span: 'last52' | 'career') {
  const table = p.splits[span]
  if (!table) return []
  const out: { label: string; data?: Record<string, string> }[] = [{ label: SURFACE_ROW[surface].label, data: table.rows[SURFACE_ROW[surface].row] }]
  if (opp?.hand === 'L' || opp?.hand === 'R') out.push({ label: opp.hand === 'L' ? 'vs gauchers' : 'vs droitiers', data: table.rows[opp.hand === 'L' ? 'vs Lefties' : 'vs Righties'] })
  if (opp?.rank != null && opp.rank <= 10) out.push({ label: 'vs top 10', data: table.rows['vs Top 10'] })
  return out
}

function PlayerSplits({ name, state, opp, surface, span, tour }: {
  name: string; state: ReturnType<typeof useTaPlayer>; opp: TaPlayer | undefined; surface: Surface; span: 'last52' | 'career'; tour: string
}) {
  const p = state.data
  const desc = p ? [handLabel(p.hand), p.backhand ? `revers à ${p.backhand === '1' ? 'une main' : 'deux mains'}` : null, p.rank ? `n°${p.rank}` : null].filter(Boolean).join(' · ') : ''
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-ink pb-1">
        <span className="truncate text-sm font-semibold">{name}</span>
        {p && <a href={taUrl(p.slug, tour)} target="_blank" rel="noreferrer" className="text-[11px] text-faint hover:text-ink">{desc || 'fiche'} ↗</a>}
      </div>
      {state.loading && <p className="py-3 text-xs text-faint">Chargement des splits…</p>}
      {state.error && <p className="py-3 text-xs text-faint">{state.error}</p>}
      {p && (() => {
        const rows = rowsFor(p, opp, surface, span)
        if (!rows.length) return <p className="py-3 text-xs text-faint">Pas de splits sur le circuit principal.</p>
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] whitespace-nowrap font-mono text-[12px]">
              <thead><tr className="text-muted">
                <th className="py-1.5 text-left font-sans font-medium" />
                {COLS.map(([k, label, tip]) => <th key={k} title={tip} className="px-1 text-right font-sans font-medium">{label}</th>)}
              </tr></thead>
              <tbody>
                {rows.map(r => {
                  const few = r.data && Number(r.data.M) < 5
                  return (
                    <tr key={r.label} className={`border-t border-line ${few ? 'text-faint' : ''}`} title={few ? 'Moins de 5 matchs : échantillon faible' : undefined}>
                      <td className="py-1.5 pr-2 font-sans">{r.label}</td>
                      {COLS.map(([k]) => <td key={k} className="px-1 text-right">{r.data?.[k] || '—'}</td>)}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      })()}
    </div>
  )
}

export function TaSplits({ a, b, surface, tour }: { a: string; b: string; surface: Surface; tour: string }) {
  const [span, setSpan] = useState<'last52' | 'career'>('last52')
  const sa = useTaPlayer(a, tour)
  const sb = useTaPlayer(b, tour)
  return (
    <div className="mt-5 border-t border-line pt-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Splits Tennis Abstract <span className="font-normal text-faint">· circuit principal</span></h3>
        <div className="flex gap-1">
          {([['last52', '52 semaines'], ['career', 'Carrière']] as const).map(([k, l]) => (
            <button key={k} data-on={span === k} onClick={() => setSpan(k)} className="pill px-2.5 py-1 text-xs">{l}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-5">
        <PlayerSplits name={a} state={sa} opp={sb.data} surface={surface} span={span} tour={tour} />
        <PlayerSplits name={b} state={sb} opp={sa.data} surface={surface} span={span} tour={tour} />
      </div>
    </div>
  )
}
