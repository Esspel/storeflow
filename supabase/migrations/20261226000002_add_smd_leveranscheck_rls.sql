-- RLS for SMD-leveranscheck tables: endast inloggade sessionsanvändare (auth via x-session-token)
BEGIN;

-- EAN-cache: läs/skriv för alla sessionsanvändare (cachen är butiksövergripande referensdata)
ALTER TABLE public.smd_leveranscheck_ean_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session users can read EAN cache" ON public.smd_leveranscheck_ean_cache;
CREATE POLICY "Session users can read EAN cache"
  ON public.smd_leveranscheck_ean_cache
  FOR SELECT
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL);

DROP POLICY IF EXISTS "Session users can upsert EAN cache" ON public.smd_leveranscheck_ean_cache;
CREATE POLICY "Session users can upsert EAN cache"
  ON public.smd_leveranscheck_ean_cache
  FOR ALL
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL)
  WITH CHECK (app_current_user_id() IS NOT NULL);

-- Check-state: läs/skriv för sessionsanvändare
ALTER TABLE public.smd_leveranscheck_checks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session users can read checks" ON public.smd_leveranscheck_checks;
CREATE POLICY "Session users can read checks"
  ON public.smd_leveranscheck_checks
  FOR SELECT
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL);

DROP POLICY IF EXISTS "Session users can write checks" ON public.smd_leveranscheck_checks;
CREATE POLICY "Session users can write checks"
  ON public.smd_leveranscheck_checks
  FOR ALL
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL)
  WITH CHECK (app_current_user_id() IS NOT NULL);

COMMIT;
