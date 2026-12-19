BEGIN;

DROP POLICY IF EXISTS "Authenticated users can view stores" ON public.stores;
DROP POLICY IF EXISTS "Anyone can read stores" ON public.stores;
DROP POLICY IF EXISTS "Session users can view assigned stores" ON public.stores;

CREATE POLICY "Session users can view assigned stores"
  ON public.stores
  FOR SELECT
  TO anon, authenticated
  USING (
    app_current_user_id() IS NOT NULL
    AND (
      app_current_user_role() = 'admin'
      OR id = ANY(app_user_store_ids())
      OR id = app_current_store_id()
    )
  );

DROP POLICY IF EXISTS "Authenticated users can read user_stores" ON public.user_stores;
DROP POLICY IF EXISTS "Users can read user_stores" ON public.user_stores;
DROP POLICY IF EXISTS "Anyone can view user_stores" ON public.user_stores;
DROP POLICY IF EXISTS "Users can view their own store assignments" ON public.user_stores;
DROP POLICY IF EXISTS "Session users can view user_stores" ON public.user_stores;
DROP POLICY IF EXISTS "Session users can view assigned user_stores" ON public.user_stores;

CREATE POLICY "Session users can view assigned user_stores"
  ON public.user_stores
  FOR SELECT
  TO anon, authenticated
  USING (
    app_current_user_id() IS NOT NULL
    AND (
      user_id = app_current_user_id()
      OR store_id = ANY(app_user_store_ids())
      OR app_current_user_role() = 'admin'
    )
  );

DROP POLICY IF EXISTS "Require session to read stores" ON public.stores;
CREATE POLICY "Require session to read stores"
  ON public.stores
  AS RESTRICTIVE
  FOR SELECT
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL);

DROP POLICY IF EXISTS "Require session to read user_stores" ON public.user_stores;
CREATE POLICY "Require session to read user_stores"
  ON public.user_stores
  AS RESTRICTIVE
  FOR SELECT
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL);

DROP POLICY IF EXISTS "Require session to read app_users" ON public.app_users;
CREATE POLICY "Require session to read app_users"
  ON public.app_users
  AS RESTRICTIVE
  FOR SELECT
  TO anon, authenticated
  USING (app_current_user_id() IS NOT NULL);

COMMIT;
