-- Add per-user hidden_pages column so admins can hide specific routes/links for individual users
ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS hidden_pages text[] NOT NULL DEFAULT '{}';
