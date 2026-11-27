// Fiches joueur Tennis Abstract (splits carrière / 52 semaines, main, classement) via la fonction Supabase « ta-player ».
// Cache partagé dans ta_player_cache : une fiche complète est relue au plus une fois par 24 h, une fiche partielle
// (page joueur limitée en fréquence par Tennis Abstract) au bout d'1 h. En cas d'échec, l'ancienne fiche reste affichée.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export interface TaSplitTable { cols: string[]; rows: Record<string, Record<string, string>> }
export interface TaPlayer {
  slug: string
  partial: boolean
  fullname: string | null
  rank: number | null
  hand: string | null          // R, L (null si inconnue)
  backhand: string | null      // 1, 2
  country: string | null
  splits: { career: TaSplitTable | null; last52: TaSplitTable | null }
  fetchedAt: string
}

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** « Félix Auger-Aliassime » → « FelixAugerAliassime » (même règle que la fonction). */
export function taSlug(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '')
}

export function taUrl(slug: string, tour: string) {
  return `https://www.tennisabstract.com/cgi-bin/${tour === 'WTA' ? 'wplayer' : 'player'}.cgi?p=${slug}`
}

export async function loadTaPlayer(name: string, tour: string): Promise<{ data?: TaPlayer; error?: string }> {
  const slug = taSlug(name)
  if (!slug) return { error: 'Nom manquant' }
  const { data: row } = await supabase.from('ta_player_cache').select('data, fetched_at').eq('slug', slug).maybeSingle()
  const cached = row?.data as TaPlayer | undefined
  if (cached && Date.now() - new Date(row!.fetched_at).getTime() < (cached.partial ? HOUR : DAY)) return { data: cached }

  const { data, error } = await supabase.functions.invoke('ta-player', { body: { name, tour } })
  if (error || !data?.slug) {
    if (cached) return { data: cached }            // Tennis Abstract indisponible : on garde la dernière fiche
    let msg = 'Splits indisponibles'
    try { const body = await (error as { context?: Response })?.context?.json(); if (body?.error) msg = body.error } catch { /* réponse illisible */ }
    return { error: msg }
  }
  await supabase.from('ta_player_cache').upsert({ slug, data, fetched_at: new Date().toISOString() })
  return { data: data as TaPlayer }
}

/** Fiche d'un joueur, chargée dès que le nom est connu. */
export function useTaPlayer(name: string | null, tour: string) {
  const [state, setState] = useState<{ key: string; data?: TaPlayer; error?: string } | null>(null)
  const key = name ? `${tour}:${name}` : ''
  useEffect(() => {
    if (!name) return
    let alive = true
    loadTaPlayer(name, tour).then(r => { if (alive) setState({ key: `${tour}:${name}`, ...r }) })
    return () => { alive = false }
  }, [name, tour])
  const current = state && state.key === key ? state : null
  return { loading: !!name && !current, data: current?.data, error: current?.error }
}

// ── Elo hebdomadaire (fonction « ta-elo ») ─────────────────────────

export interface TaEloList { tour: 'ATP' | 'WTA'; lastUpdate: string | null; rows: { player: string; elo: number; helo: number | null; celo: number | null; gelo: number | null }[] }

export async function fetchTaElo(tour: 'ATP' | 'WTA'): Promise<{ data?: TaEloList; error?: string }> {
  const { data, error } = await supabase.functions.invoke('ta-elo', { body: { tour } })
  if (error || !data?.rows) {
    let msg = 'Tennis Abstract indisponible'
    try { const body = await (error as { context?: Response })?.context?.json(); if (body?.error) msg = body.error } catch { /* réponse illisible */ }
    return { error: msg }
  }
  return { data: data as TaEloList }
}
