-- Add image_url column to smd_leveranscheck_ean_cache so product photos persist server-side
-- and are available across devices (desktop and mobile)
ALTER TABLE smd_leveranscheck_ean_cache
  ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Index not needed on image_url (it's just a stored URL)
