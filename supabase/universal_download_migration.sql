-- ==============================================================================
-- ACTIVEPAD UNIVERSAL APK DOWNLOAD LINK MANAGEMENT MIGRATION
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)
-- ==============================================================================

-- 1. Ensure required columns exist on the releases table
ALTER TABLE public.releases 
ADD COLUMN IF NOT EXISTS download_url TEXT,
ADD COLUMN IF NOT EXISTS version_name TEXT,
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Backfill download_url from file_path where file_path is already a URL
UPDATE public.releases
SET download_url = file_path
WHERE download_url IS NULL 
  AND file_path IS NOT NULL 
  AND (file_path LIKE 'https://%' OR file_path LIKE 'http://%');

-- 3. Clean up any multiple active releases so only the newest remains active
WITH latest_active AS (
  SELECT id FROM public.releases 
  WHERE is_active = true 
  ORDER BY created_at DESC 
  LIMIT 1
)
UPDATE public.releases
SET is_active = false
WHERE is_active = true 
  AND id NOT IN (SELECT id FROM latest_active);

-- 4. Set up Row Level Security (RLS) policies for releases table
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Policy: Public and authenticated users can view releases
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'releases' AND policyname = 'Public and admins can view releases'
  ) THEN
    CREATE POLICY "Public and admins can view releases"
    ON public.releases FOR SELECT
    USING (true);
  END IF;

  -- Policy: Authenticated admins can insert new releases
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'releases' AND policyname = 'Admins can insert releases'
  ) THEN
    CREATE POLICY "Admins can insert releases"
    ON public.releases FOR INSERT
    TO authenticated
    WITH CHECK (true);
  END IF;

  -- Policy: Authenticated admins can update releases
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'releases' AND policyname = 'Admins can update releases'
  ) THEN
    CREATE POLICY "Admins can update releases"
    ON public.releases FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);
  END IF;

  -- Policy: Authenticated admins can delete releases
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'releases' AND policyname = 'Admins can delete releases'
  ) THEN
    CREATE POLICY "Admins can delete releases"
    ON public.releases FOR DELETE
    TO authenticated
    USING (true);
  END IF;
END $$;

-- 5. Force PostgREST to reload its schema cache immediately
-- This prevents the "PGRST204: Could not find the 'download_url' column in schema cache" error!
NOTIFY pgrst, 'reload schema';

