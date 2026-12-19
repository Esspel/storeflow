-- Speeds up newest-first delivery signature queries under store-scoped RLS.
CREATE INDEX IF NOT EXISTS idx_store_product_deliveries_store_updated_at_id
  ON public.store_product_deliveries (store_id, updated_at DESC, id DESC);
