-- RPC for upserting SMD delivery check state (bypasses client-side RLS issues)
CREATE OR REPLACE FUNCTION public.upsert_smd_check(
  p_order_id TEXT,
  p_article_number TEXT,
  p_expected_dfp NUMERIC,
  p_scanned_dfp NUMERIC,
  p_scanned_kfp NUMERIC
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.smd_leveranscheck_checks (order_id, article_number, expected_dfp, scanned_dfp, scanned_kfp, updated_at)
  VALUES (p_order_id, p_article_number, p_expected_dfp, p_scanned_dfp, p_scanned_kfp, NOW())
  ON CONFLICT (order_id, article_number)
  DO UPDATE SET
    expected_dfp = EXCLUDED.expected_dfp,
    scanned_dfp = EXCLUDED.scanned_dfp,
    scanned_kfp = EXCLUDED.scanned_kfp,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_smd_check(TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC) TO anon, authenticated;
