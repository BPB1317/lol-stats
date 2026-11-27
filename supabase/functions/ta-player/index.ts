// Relais Tennis Abstract : lit la fiche publique d'un joueur (page player.cgi + fragment jsfrags) et renvoie ses splits en JSON.
// Tennis Abstract n'autorise pas la lecture directe depuis le navigateur (pas de CORS) : ce relais la fait côté serveur.
// Réservé aux comptes connectés (vérification du jeton auprès de Supabase Auth). Aucune clé secrète utilisée.
// Le cache 24 h est géré par le site (table ta_player_cache) : la fonction ne lit Tennis Abstract qu'à la demande.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const BASE = 'https://www.tennisabstract.com'
const SPLIT_TABLES = { career: 'Career Tour-Level Splits', last52: 'Last 52 Weeks Tour-Level Splits' } as const

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** « Félix Auger-Aliassime » → « FelixAugerAliassime » (format des pages Tennis Abstract). */
function toSlug(name: unknown): string {
  if (typeof name !== 'string') return ''
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '')
}

async function get(path: string): Promise<string | null> {
  const r = await fetch(`${BASE}/${path}`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; notebook)' } })
  return r.ok ? await r.text() : null
}

const clean = (s: string) =>
  s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim()

/** Tableau de splits « titre » de la fiche : { cols, rows: { libellé: { colonne: valeur } } }. */
function splitTable(frag: string, title: string) {
  const i = frag.indexOf(title)
  if (i < 0) return null
  const seg = frag.slice(i, frag.indexOf('</table>', i))
  const cols = [...seg.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => clean(m[1]))
  const rows: Record<string, Record<string, string>> = {}
  for (const tr of seg.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => clean(m[1]))
    if (cells.length < 2) continue
    rows[cells[0]] = Object.fromEntries(cols.slice(1).map((c, k) => [c, cells[k + 1] ?? '']))
  }
  return { cols: cols.slice(1), rows }
}

/** Variables de la page joueur (nom, classement actuel, main, revers, pays, naissance). Le fichier jsmatches est parfois périmé : on lit la page elle-même. */
function meta(js: string | null) {
  const v = (k: string) => js?.match(new RegExp(`var ${k}\\s*=\\s*(?:'([^']*)'|"([^"]*)"|(-?\\d+))`))?.slice(1).find(x => x != null) ?? null
  const num = (k: string) => { const x = v(k); return x != null && /^\d+$/.test(x) ? Number(x) : null }
  return { fullname: v('fullname'), rank: num('currentrank'), peakRank: num('peakrank'), hand: v('hand'), backhand: v('backhand'), country: v('country'), dob: v('dob') }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)

  // Compte connecté obligatoire : Supabase Auth valide le jeton de l'utilisateur
  const user = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
  })
  if (!user.ok) return json({ error: 'non connecté' }, 401)

  const { name, tour } = await req.json().catch(() => ({ name: null, tour: null }))
  const slug = toSlug(name)
  if (!slug) return json({ error: 'nom manquant' }, 400)

  try {
    const page = tour === 'WTA' ? 'wplayer' : 'player'
    const [frag, html] = await Promise.all([get(`jsfrags/${slug}.js`), get(`cgi-bin/${page}.cgi?p=${slug}`)])
    if (!frag) return json({ error: 'fiche introuvable sur Tennis Abstract', slug }, 404)
    // La page joueur est limitée en fréquence par Tennis Abstract (429) : à défaut, main et nom viennent du fichier
    // jsmatches (parfois ancien) et le classement reste vide plutôt que faux. « partial » = à relire plus tôt.
    let info = meta(html)
    const partial = !info.fullname
    if (partial) {
      const old = meta(await get(`jsmatches/${slug}.js`))
      info = { ...old, rank: null, peakRank: null, hand: old.hand === 'U' ? null : old.hand }
    }
    return json({
      slug,
      partial,
      ...info,
      splits: { career: splitTable(frag, SPLIT_TABLES.career), last52: splitTable(frag, SPLIT_TABLES.last52) },
      fetchedAt: new Date().toISOString(),
    })
  } catch (e) {
    return json({ error: `Tennis Abstract injoignable : ${(e as Error).message}`, slug }, 502)
  }
})
