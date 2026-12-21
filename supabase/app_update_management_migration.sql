-- ==============================================================================
-- ACTIVEPAD MAX: APP UPDATE SETTINGS & DOWNLOAD SYSTEM MIGRATION
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)
-- ==============================================================================

-- 1. Create the app_update_settings table if it doesn't already exist
CREATE TABLE IF NOT EXISTS public.app_update_settings (
  id BIGINT PRIMARY KEY DEFAULT 1,
  update_enabled BOOLEAN NOT NULL DEFAULT false,
  update_download_url TEXT,
  button_text TEXT NOT NULL DEFAULT 'Update APK',
  version_hint TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT app_update_settings_single_row CHECK (id = 1)
);

-- 2. Safely add columns if the table already existed with an earlier schema
ALTER TABLE public.app_update_settings 
  ADD COLUMN IF NOT EXISTS update_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS update_download_url TEXT,
  ADD COLUMN IF NOT EXISTS button_text TEXT NOT NULL DEFAULT 'Update APK',
  ADD COLUMN IF NOT EXISTS version_hint TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 3. Synchronize old column names if they were previously created
DO $$
BEGIN
  -- If is_enabled exists, backfill into update_enabled
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'app_update_settings' AND column_name = 'is_enabled'
  ) THEN
    UPDATE public.app_update_settings 
    SET update_enabled = is_enabled 
    WHERE update_enabled IS NULL OR update_enabled = false;
  END IF;

  -- If update_url exists, backfill into update_download_url
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'app_update_settings' AND column_name = 'update_url'
  ) THEN
    UPDATE public.app_update_settings 
    SET update_download_url = update_url 
    WHERE (update_download_url IS NULL OR update_download_url = '') AND update_url IS NOT NULL;
  END IF;
END $$;

-- 4. Seed default row for id = 1 if not present
INSERT INTO public.app_update_settings (id, update_enabled, update_download_url, button_text, updated_at)
VALUES (1, false, NULL, 'Update APK', NOW())
ON CONFLICT (id) DO NOTHING;

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.app_update_settings ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
-- Policy 1: Public visitors (and authenticated clients) can READ update settings
DROP POLICY IF EXISTS "Public can view update settings" ON public.app_update_settings;
CREATE POLICY "Public can view update settings"
ON public.app_update_settings
FOR SELECT
TO anon, authenticated
USING (true);

-- Policy 2: Privileged service role can manage (INSERT, UPDATE, DELETE) settings
DROP POLICY IF EXISTS "Admins can manage update settings" ON public.app_update_settings;
CREATE POLICY "Admins can manage update settings"
ON public.app_update_settings
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- Policy 3: Authenticated users (if Supabase Auth is enabled) can manage settings
DROP POLICY IF EXISTS "Authenticated users can manage update settings" ON public.app_update_settings;
CREATE POLICY "Authenticated users can manage update settings"
ON public.app_update_settings
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 7. Grant schema and table permissions
-- Revoke direct mutation permissions from public/anonymous roles
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.app_update_settings FROM public, anon;

-- Grant proper permissions to anon, authenticated, and service_role
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.app_update_settings TO anon, authenticated;
GRANT ALL ON public.app_update_settings TO service_role;
