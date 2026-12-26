BEGIN;

CREATE TABLE IF NOT EXISTS public.smd_leveranscheck_order_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  orders JSONB NOT NULL CHECK (jsonb_typeof(orders) = 'array'),
  page_index INTEGER NOT NULL DEFAULT 1 CHECK (page_index >= 1),
  has_more BOOLEAN NOT NULL DEFAULT TRUE,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_smd_leveranscheck_order_batches_store_fetched
  ON public.smd_leveranscheck_order_batches(store_id, fetched_at DESC);

CREATE INDEX IF NOT EXISTS idx_smd_leveranscheck_order_batches_orders
  ON public.smd_leveranscheck_order_batches USING GIN (orders jsonb_path_ops);

ALTER TABLE public.smd_leveranscheck_order_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session users can read SMD order batches"
  ON public.smd_leveranscheck_order_batches;
CREATE POLICY "Session users can read SMD order batches"
  ON public.smd_leveranscheck_order_batches
  FOR SELECT
  TO anon, authenticated
  USING (
    app_current_user_id() IS NOT NULL
    AND store_id = app_current_store_id()
  );

DROP POLICY IF EXISTS "Session users can insert SMD order batches"
  ON public.smd_leveranscheck_order_batches;
CREATE POLICY "Session users can insert SMD order batches"
  ON public.smd_leveranscheck_order_batches
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    app_current_user_id() IS NOT NULL
    AND store_id = app_current_store_id()
  );

DROP POLICY IF EXISTS "Session users can read checks"
  ON public.smd_leveranscheck_checks;
CREATE POLICY "Session users can read checks"
  ON public.smd_leveranscheck_checks
  FOR SELECT
  TO anon, authenticated
  USING (
    app_current_user_id() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.smd_leveranscheck_order_batches batch
      WHERE batch.store_id = app_current_store_id()
        AND batch.orders @> jsonb_build_array(
          jsonb_build_object('orderId', smd_leveranscheck_checks.order_id)
        )
    )
  );

DROP POLICY IF EXISTS "Session users can write checks"
  ON public.smd_leveranscheck_checks;
CREATE POLICY "Session users can write checks"
  ON public.smd_leveranscheck_checks
  FOR ALL
  TO anon, authenticated
  USING (
    app_current_user_id() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.smd_leveranscheck_order_batches batch
      WHERE batch.store_id = app_current_store_id()
        AND batch.orders @> jsonb_build_array(
          jsonb_build_object('orderId', smd_leveranscheck_checks.order_id)
        )
    )
  )
  WITH CHECK (
    app_current_user_id() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.smd_leveranscheck_order_batches batch
      WHERE batch.store_id = app_current_store_id()
        AND batch.orders @> jsonb_build_array(
          jsonb_build_object('orderId', smd_leveranscheck_checks.order_id)
        )
    )
  );

COMMIT;
