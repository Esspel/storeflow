BEGIN;

REVOKE SELECT ON TABLE public.app_users FROM PUBLIC, anon, authenticated;
REVOKE SELECT (
  password_hash,
  quick_pin_hash,
  barcode_id,
  failed_login_count,
  locked_until
) ON TABLE public.app_users FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id,
  username,
  display_name,
  role,
  role_manually_set,
  employee_group,
  store_id,
  active_store_id,
  is_active,
  must_change_password,
  last_login,
  created_at,
  updated_at,
  hierarchy_level,
  forening_id,
  distrikt_id,
  hidden_pages
) ON TABLE public.app_users TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.hash_password(plain_password text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  RETURN crypt(plain_password, gen_salt('bf', 12));
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_quick_pin(p_user_id uuid, p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_hash text;
  v_cost integer;
BEGIN
  SELECT quick_pin_hash
  INTO v_hash
  FROM public.app_users
  WHERE id = p_user_id AND is_active = true;

  IF v_hash IS NULL OR crypt(p_pin, v_hash) IS DISTINCT FROM v_hash THEN
    RETURN false;
  END IF;

  v_cost := substring(v_hash FROM '^\$2[aby]\$([0-9]{2})\$')::integer;
  IF coalesce(v_cost, 0) < 12 THEN
    UPDATE public.app_users
    SET quick_pin_hash = crypt(p_pin, gen_salt('bf', 12))
    WHERE id = p_user_id AND quick_pin_hash = v_hash;
  END IF;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_quick_pin(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_quick_pin(uuid, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.lookup_user_by_barcode(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_user_by_barcode(text, uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.update_user_credentials(uuid, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_user_credentials(uuid, text, text, boolean, boolean)
  TO service_role;

COMMIT;
