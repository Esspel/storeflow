-- Add table for EAN caching in StoreFlow
CREATE TABLE IF NOT EXISTS smd_leveranscheck_ean_cache (
  article_number TEXT NOT NULL,
  ean_type TEXT NOT NULL CHECK (ean_type IN ('dfp', 'kfp')),
  ean_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (article_number, ean_type)
);

-- Index for faster lookups
CREATE INDEX IF NOT EXISTS idx_smd_leveranscheck_ean_cache_article ON smd_leveranscheck_ean_cache(article_number);
CREATE INDEX IF NOT EXISTS idx_smd_leveranscheck_ean_cache_ean ON smd_leveranscheck_ean_cache(ean_code);