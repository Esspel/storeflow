ALTER TABLE public.smd_leveranscheck_checks
  ADD COLUMN IF NOT EXISTS scanned_kfp NUMERIC NOT NULL DEFAULT 0;
