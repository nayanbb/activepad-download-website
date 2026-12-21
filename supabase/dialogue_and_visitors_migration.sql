-- ==============================================================================
-- ACTIVEPAD DIALOGUE SOUND PACKS & PRIVACY-FRIENDLY VISITOR COUNTER MIGRATION
-- Run this complete script in your Supabase SQL Editor:
--   Supabase Dashboard -> SQL Editor -> New query -> Paste & Run
-- ==============================================================================

-- Architecture note:
--   Admin authentication uses custom server-validated credentials (ADMIN_USERNAME /
--   ADMIN_PASSWORD) and HMAC-SHA256 HTTP-only session cookies. All admin reads and
--   writes execute strictly in protected Next.js API routes using the server-only
--   SUPABASE_SERVICE_ROLE_KEY after verifying the admin cookie + CSRF token.
--   Row Level Security remains ENABLED on every table with zero public writes.

-- 1. Create or upgrade public.dialogue_packs cleanly & idempotently
CREATE TABLE IF NOT EXISTS public.dialogue_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  short_description TEXT NOT NULL,
  detailed_description TEXT,
  version TEXT NOT NULL,
  release_date DATE NOT NULL DEFAULT CURRENT_DATE,
  download_type TEXT NOT NULL CHECK (download_type IN ('uploaded_zip', 'external_link')),
  download_url TEXT NOT NULL,
  file_size BIGINT,
  cover_image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT true,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  download_count BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade pre-existing dialogue_packs tables safely without deleting any records
ALTER TABLE public.dialogue_packs
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS short_description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS detailed_description TEXT,
  ADD COLUMN IF NOT EXISTS version TEXT NOT NULL DEFAULT '1.0',
  ADD COLUMN IF NOT EXISTS release_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS download_type TEXT NOT NULL DEFAULT 'external_link',
  ADD COLUMN IF NOT EXISTS download_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS file_size BIGINT,
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS download_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_dialogue_packs_public
ON public.dialogue_packs (is_published, is_archived, release_date DESC, created_at DESC);

-- 2. Create or upgrade visitor statistics tables cleanly & idempotently
CREATE TABLE IF NOT EXISTS public.website_visit_stats (
  visit_date DATE PRIMARY KEY,
  total_visits BIGINT NOT NULL DEFAULT 0,
  unique_visitors BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.website_visit_stats
  ADD COLUMN IF NOT EXISTS total_visits BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_visitors BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_website_visit_stats_date
ON public.website_visit_stats (visit_date DESC);

CREATE TABLE IF NOT EXISTS public.website_visit_tokens (
  visit_date DATE NOT NULL,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (visit_date, token_hash)
);

-- 3. Enable RLS on all tables (never disable RLS)
ALTER TABLE public.dialogue_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_visit_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_visit_tokens ENABLE ROW LEVEL SECURITY;

-- 4. Clean up any outdated or conflicting policies on these tables idempotently
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('admin_users', 'dialogue_packs', 'website_visit_stats', 'website_visit_tokens')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.is_admin();
DROP TABLE IF EXISTS public.admin_users;

-- 5. Least-privilege SQL table grants
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE ALL ON public.dialogue_packs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dialogue_packs TO anon, authenticated;
GRANT ALL ON public.dialogue_packs TO service_role;

REVOKE ALL ON public.website_visit_stats FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.website_visit_stats TO service_role;

REVOKE ALL ON public.website_visit_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.website_visit_tokens TO service_role;

-- 6. Strict RLS Policies
-- Public visitors (and any browser anon/authenticated client) can read ONLY
-- published, non-archived dialogue packs. All INSERT, UPDATE, DELETE operations
-- and admin/draft/archived reads occur exclusively on verified server routes using
-- SUPABASE_SERVICE_ROLE_KEY (which enforces custom admin cookie + CSRF checks first).
CREATE POLICY "Public can view published dialogue packs"
ON public.dialogue_packs FOR SELECT
TO anon, authenticated
USING (is_published = true AND is_archived = false);

-- Note: public.website_visit_stats and public.website_visit_tokens intentionally grant
-- NO anon/authenticated direct table policies. Anonymous pings write via the
-- SECURITY DEFINER RPC below, and admin stats reads run on the server via service_role.

-- 7. Privacy-safe RPCs
CREATE OR REPLACE FUNCTION public.record_dialogue_download(pack_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.dialogue_packs
  SET download_count = download_count + 1
  WHERE id = pack_id
    AND is_published = true
    AND is_archived = false;
END;
$$;

REVOKE ALL ON FUNCTION public.record_dialogue_download(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_dialogue_download(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_website_visit(
  p_token_hash TEXT,
  p_count_visit BOOLEAN DEFAULT true
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_is_unique BOOLEAN := false;
BEGIN
  IF p_token_hash IS NULL OR length(trim(p_token_hash)) < 16 THEN
    RETURN;
  END IF;

  DELETE FROM public.website_visit_tokens
  WHERE visit_date < (v_today - 2);

  INSERT INTO public.website_visit_stats (visit_date, total_visits, unique_visitors)
  VALUES (v_today, 0, 0)
  ON CONFLICT (visit_date) DO NOTHING;

  INSERT INTO public.website_visit_tokens (visit_date, token_hash)
  VALUES (v_today, left(trim(p_token_hash), 128))
  ON CONFLICT (visit_date, token_hash) DO NOTHING;

  v_is_unique := FOUND;

  UPDATE public.website_visit_stats
  SET
    total_visits = total_visits + CASE WHEN p_count_visit THEN 1 ELSE 0 END,
    unique_visitors = unique_visitors + CASE WHEN v_is_unique THEN 1 ELSE 0 END,
    updated_at = NOW()
  WHERE visit_date = v_today;
END;
$$;

REVOKE ALL ON FUNCTION public.record_website_visit(TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_website_visit(TEXT, BOOLEAN) TO anon, authenticated, service_role;

-- 8. Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
