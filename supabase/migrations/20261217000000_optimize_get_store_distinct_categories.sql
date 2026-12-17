-- Optimization for get_store_distinct_categories to prevent timeouts
-- Adds composite indices to allow Index Only Scans for category lookups per store.

-- 1. Add index to products for (store_id, category)
CREATE INDEX IF NOT EXISTS idx_products_store_category
  ON products(store_id, category)
  WHERE category IS NOT NULL AND category <> '';

-- 2. Add index to store_product_deliveries for (store_id, category)
CREATE INDEX IF NOT EXISTS idx_store_product_deliveries_store_category
  ON store_product_deliveries(store_id, category)
  WHERE category IS NOT NULL AND category <> '';

-- 3. Re-define the function using UNION ALL for better performance (one final DISTINCT handles it)
CREATE OR REPLACE FUNCTION get_store_distinct_categories(p_store_id uuid)
RETURNS TABLE(category text)
LANGUAGE sql
STABLE
AS $$
  SELECT DISTINCT combined.category
  FROM (
    SELECT category
    FROM store_product_deliveries
    WHERE store_id = p_store_id AND category IS NOT NULL AND category <> ''
    UNION ALL
    SELECT category
    FROM products
    WHERE store_id = p_store_id AND category IS NOT NULL AND category <> ''
  ) AS combined;
$$;
