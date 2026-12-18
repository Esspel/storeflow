-- Supports newest-first queries ordered by updated_at and id.
CREATE INDEX IF NOT EXISTS idx_store_product_deliveries_updated_at_id
  ON public.store_product_deliveries (updated_at DESC, id DESC);
