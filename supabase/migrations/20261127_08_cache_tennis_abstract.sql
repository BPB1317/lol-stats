-- ============================================================
-- Cache des fiches joueur Tennis Abstract (splits carrière / 52 semaines, main, classement).
-- Une fiche est relue au plus une fois par 24 h, partagée entre les deux comptes : charge minimale sur Tennis Abstract.
-- Peut être relancée sans risque.
-- ============================================================

CREATE TABLE IF NOT EXISTS ta_player_cache (
  slug TEXT PRIMARY KEY,                       -- nom de page Tennis Abstract (ex. JannikSinner)
  data JSONB NOT NULL,                         -- fiche analysée par la fonction ta-player
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ta_player_cache ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON ta_player_cache;
CREATE POLICY "auth_all" ON ta_player_cache FOR ALL TO authenticated USING (true) WITH CHECK (true);
