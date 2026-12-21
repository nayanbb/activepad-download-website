-- ============================================================================
-- Activepad Max – Mandatory App Update Configuration
-- Dedicated table (preserves existing app_update_settings & releases tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mandatory_app_update (
    id TEXT PRIMARY KEY DEFAULT 'current',
    update_enabled BOOLEAN NOT NULL DEFAULT false,
    update_message TEXT NOT NULL DEFAULT 'A new version of Activepad Max is available. Please update to continue using the application.',
    update_url TEXT NOT NULL DEFAULT 'https://activepad-website.vercel.app',
    minimum_supported_version_code INTEGER NOT NULL DEFAULT 1 CHECK (minimum_supported_version_code >= 1),
    latest_version_name TEXT NOT NULL DEFAULT '1.0.0',
    latest_version_code INTEGER NOT NULL DEFAULT 1 CHECK (latest_version_code >= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.mandatory_app_update (
    id,
    update_enabled,
    update_message,
    update_url,
    minimum_supported_version_code,
    latest_version_name,
    latest_version_code
)
VALUES (
    'current',
    false,
    'A new version of Activepad Max is available. Please update to continue using the application.',
    'https://activepad-website.vercel.app',
    1,
    '1.0.0',
    1
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.mandatory_app_update ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read mandatory app update" ON public.mandatory_app_update;
CREATE POLICY "Public can read mandatory app update"
ON public.mandatory_app_update FOR SELECT
TO anon, authenticated
USING (true);

REVOKE ALL ON public.mandatory_app_update FROM anon, authenticated, public;
GRANT SELECT ON public.mandatory_app_update TO anon, authenticated;
GRANT ALL ON public.mandatory_app_update TO service_role;
