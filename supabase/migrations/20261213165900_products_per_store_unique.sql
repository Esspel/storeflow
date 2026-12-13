-- ============================================================================
-- MIGRATION: Products — per-store uniqueness instead of global
-- DESKRIPTION: sap_article_id och ean var globalt unika, vilket blockerar
--   samma artikel i två butiker. Ersätts med UNIQUE(store_id, sap_article_id)
--   och UNIQUE(store_id, ean) (båda redan definierade vid tabellskapande men
--   de globala constraints blockerade). FK från store_product_deliveries
--   byggs om till komposit-FK mot (store_id, sap_article_id).
-- ============================================================================

BEGIN;

-- 1. Avduppa produkter per butik (behåll äldsta raden) före unique-constraint
DELETE FROM products p
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY store_id, sap_article_id
           ORDER BY created_at ASC NULLS LAST, id
         ) AS rn
  FROM products
  WHERE sap_article_id IS NOT NULL AND store_id IS NOT NULL
) ranked
WHERE p.id = ranked.id AND ranked.rn > 1;

-- 2. Avduppa ean per butik (behåll äldsta raden)
DELETE FROM products p
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY store_id, ean
           ORDER BY created_at ASC NULLS LAST, id
         ) AS rn
  FROM products
  WHERE ean IS NOT NULL AND store_id IS NOT NULL
) ranked
WHERE p.id = ranked.id AND ranked.rn > 1;

-- 3. Släpp FK från store_product_deliveries FÖRST — den enkla FK:n pekar på den
--    globala unique-constrainten, som annars inte går att droppa (SQLSTATE 2BP01).
DO $$
DECLARE
  fk_name text;
BEGIN
  SELECT conname INTO fk_name
  FROM pg_constraint
  WHERE conrelid = 'public.store_product_deliveries'::regclass
    AND contype = 'f'
    AND confrelid = 'public.products'::regclass
    AND array_length(conkey, 1) = 1;

  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.store_product_deliveries DROP CONSTRAINT %I', fk_name);
  END IF;
END $$;

-- 4. Släpp globala unique-constraints
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_sap_article_id_key;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_ean_unique;

-- 5. Säkerställ per-butik-unika nycklar (NULL store_id/sap/ean tillåts flera,
--    standard SQL-semantik för UNIQUE med NULL)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_store_sap_unique'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_store_sap_unique UNIQUE (store_id, sap_article_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_store_ean_unique'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_store_ean_unique UNIQUE (store_id, ean);
  END IF;
END $$;

-- 6. Seeda saknade produkt-rader: leveranser i butik B kan ha pekat (via den
--    gamla globala FK:n) på en produkt som bara fanns i butik A. Utan seedning
--    failar komposit-FK:n (23503). Namn/brand/bnr tas från leveransen.
INSERT INTO public.products (store_id, sap_article_id, name, brand, bnr)
SELECT d.store_id,
       d.sap_article_id,
       COALESCE(NULLIF(MAX(d.product_name), ''), d.sap_article_id),
       MAX(d.brand),
       MAX(d.bnr)
FROM public.store_product_deliveries d
WHERE d.store_id IS NOT NULL
  AND d.sap_article_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.store_id = d.store_id AND p.sap_article_id = d.sap_article_id
  )
GROUP BY d.store_id, d.sap_article_id
ON CONFLICT (store_id, sap_article_id) DO NOTHING;

-- 7. Lägg till komposit-FK från store_product_deliveries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_product_deliveries_store_product_fk'
  ) THEN
    ALTER TABLE public.store_product_deliveries
      ADD CONSTRAINT store_product_deliveries_store_product_fk
      FOREIGN KEY (store_id, sap_article_id)
      REFERENCES public.products (store_id, sap_article_id)
      ON DELETE CASCADE;
  END IF;
END $$;

COMMIT;
