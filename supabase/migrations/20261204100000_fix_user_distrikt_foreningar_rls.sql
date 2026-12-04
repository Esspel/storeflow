/*
  # Fix RLS policies for user_distrikt and user_foreningar

  ## Problem
  These tables have INSERT/UPDATE/DELETE policies restricted to `TO anon` only,
  but the app's authentication architecture uses the anon key with x-session-token
  header validation via app_current_user_id(). All PostgREST requests need to
  include `authenticated` in the policy to work correctly.

  ## Solution
  Update policies to include `authenticated` role alongside `anon`,
  matching the pattern used in user_stores and other tables.
*/

-- user_foreningar policies
DROP POLICY IF EXISTS "Admins can insert user_foreningar" ON user_foreningar;
CREATE POLICY "Admins can insert user_foreningar"
  ON user_foreningar FOR INSERT
  TO anon, authenticated
  WITH CHECK (app_current_user_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Admins can update user_foreningar" ON user_foreningar;
CREATE POLICY "Admins can update user_foreningar"
  ON user_foreningar FOR UPDATE
  TO anon, authenticated
  USING (app_current_user_role() IN ('admin', 'manager'))
  WITH CHECK (app_current_user_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Admins can delete user_foreningar" ON user_foreningar;
CREATE POLICY "Admins can delete user_foreningar"
  ON user_foreningar FOR DELETE
  TO anon, authenticated
  USING (app_current_user_role() IN ('admin', 'manager'));

-- user_distrikt policies
DROP POLICY IF EXISTS "Admins can insert user_distrikt" ON user_distrikt;
CREATE POLICY "Admins can insert user_distrikt"
  ON user_distrikt FOR INSERT
  TO anon, authenticated
  WITH CHECK (app_current_user_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Admins can update user_distrikt" ON user_distrikt;
CREATE POLICY "Admins can update user_distrikt"
  ON user_distrikt FOR UPDATE
  TO anon, authenticated
  USING (app_current_user_role() IN ('admin', 'manager'))
  WITH CHECK (app_current_user_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Admins can delete user_distrikt" ON user_distrikt;
CREATE POLICY "Admins can delete user_distrikt"
  ON user_distrikt FOR DELETE
  TO anon, authenticated
  USING (app_current_user_role() IN ('admin', 'manager'));