// Relais Tennis Abstract : lit le classement Elo hebdomadaire (ATP ou WTA) et le renvoie en JSON
// { tour, lastUpdate, rows: [{ player, elo, helo, celo, gelo }] }. Remplace le collage manuel du tableau.
// Réservé aux comptes connectés (vérification du jeton auprès de Supabase Auth). Aucune clé secrète utilisée :
// c'est le site, avec la session de l'utilisateur, qui écrit ensuite la liste dans tennis_elo.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const clean = (s: string) =>
  s.replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim()
const num = (s: string | undefined) => { const v = parseFloat((s ?? '').replace(',', '.')); return Number.isFinite(v) ? v : null }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)

  const user = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
  })
  if (!user.ok) return json({ error: 'non connecté' }, 401)

  const { tour } = await req.json().catch(() => ({ tour: null }))
  if (tour !== 'ATP' && tour !== 'WTA') return json({ error: 'tour ATP ou WTA attendu' }, 400)

  try {
    const r = await fetch(`https://tennisabstract.com/reports/${tour.toLowerCase()}_elo_ratings.html`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; notebook)' } })
    if (!r.ok) return json({ error: `Tennis Abstract a répondu ${r.status}` }, 502)
    const html = await r.text()
    const lastUpdate = html.match(/Last update:\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? null
    const start = html.indexOf('id="reportable"')
    if (start < 0) return json({ error: 'tableau Elo introuvable (format changé ?)' }, 502)
    const table = html.slice(start, html.indexOf('</table>', start))

    // Colonnes repérées par leur en-tête (Player, Elo, hElo, cElo, gElo) : résiste à un ajout de colonne
    const heads = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => clean(m[1]).toLowerCase())
    const col = (name: string) => heads.indexOf(name)
    const ix = { player: col('player'), elo: col('elo'), helo: col('helo'), celo: col('celo'), gelo: col('gelo') }
    if (ix.player < 0 || ix.elo < 0) return json({ error: 'colonnes Player / Elo introuvables (format changé ?)' }, 502)

    const seen = new Set<string>()
    const rows: { player: string; elo: number; helo: number | null; celo: number | null; gelo: number | null }[] = []
    for (const tr of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const c = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => clean(m[1]))
      const player = c[ix.player], elo = num(c[ix.elo])
      if (!player || elo == null || seen.has(player)) continue
      seen.add(player)
      rows.push({ player, elo, helo: ix.helo >= 0 ? num(c[ix.helo]) : null, celo: ix.celo >= 0 ? num(c[ix.celo]) : null, gelo: ix.gelo >= 0 ? num(c[ix.gelo]) : null })
    }
    if (rows.length < 100) return json({ error: `seulement ${rows.length} joueurs lus : liste refusée par prudence` }, 502)
    return json({ tour, lastUpdate, rows })
  } catch (e) {
    return json({ error: `Tennis Abstract injoignable : ${(e as Error).message}` }, 502)
  }
})
