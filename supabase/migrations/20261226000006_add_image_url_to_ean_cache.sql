-- Add image_url column to EAN cache for persisting product photos
ALTER TABLE public.smd_leveranscheck_ean_cache
  ADD COLUMN IF NOT EXISTS image_url TEXT;
