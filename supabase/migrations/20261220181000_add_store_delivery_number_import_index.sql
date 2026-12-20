CREATE INDEX IF NOT EXISTS idx_store_product_deliveries_store_delivery_number
  ON public.store_product_deliveries (store_id, delivery_number);
