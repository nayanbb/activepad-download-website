import { createPublicServerSupabase } from "@/lib/supabase-public-server";
import { readCleanEnv } from "@/lib/admin-cookie";
import {
  isValidExternalDownloadUrl,
  validateExternalDownloadUrl,
} from "@/lib/url-validator";

export interface AppUpdateSettings {
  id: number;
  update_enabled: boolean;
  update_download_url: string;
  // Aliases for cross-compatibility
  is_enabled: boolean;
  update_url: string;
  button_text: string;
  version_hint?: string | null;
  updated_at?: string;
}

export const DEFAULT_APP_UPDATE_SETTINGS: AppUpdateSettings = {
  id: 1,
  update_enabled: false,
  update_download_url: "",
  is_enabled: false,
  update_url: "",
  button_text: "Update APK",
  version_hint: null,
};

/**
 * Normalizes any database row (whether using update_enabled / update_download_url
 * or is_enabled / update_url) into a consistent AppUpdateSettings object.
 */
export function normalizeAppUpdateSettings(
  row?: Record<string, unknown> | null
): AppUpdateSettings {
  if (!row) return { ...DEFAULT_APP_UPDATE_SETTINGS };

  const rawEnabled =
    typeof row.update_enabled === "boolean"
      ? row.update_enabled
      : typeof row.is_enabled === "boolean"
      ? row.is_enabled
      : false;

  const rawUrl =
    typeof row.update_download_url === "string"
      ? row.update_download_url.trim()
      : typeof row.update_url === "string"
      ? row.update_url.trim()
      : "";

  const isValidUrl = isValidExternalDownloadUrl(rawUrl);
  const isEnabled = rawEnabled && isValidUrl;

  const buttonText =
    typeof row.button_text === "string" && row.button_text.trim()
      ? row.button_text.trim()
      : "Update APK";

  const versionHint =
    typeof row.version_hint === "string" && row.version_hint.trim()
      ? row.version_hint.trim()
      : null;

  const id = typeof row.id === "number" ? row.id : 1;

  return {
    id,
    update_enabled: isEnabled,
    update_download_url: rawUrl,
    is_enabled: isEnabled,
    update_url: rawUrl,
    button_text: buttonText,
    version_hint: versionHint,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

/**
 * Validates an update download configuration before saving.
 * When enabled, the update download URL must be a valid external HTTPS URL.
 */
export function validateAppUpdateSettingsInput(input: {
  is_enabled?: boolean;
  update_enabled?: boolean;
  update_url?: string | null;
  update_download_url?: string | null;
  button_text?: string | null;
}): { isValid: boolean; error?: string; cleanUrl: string; isEnabled: boolean } {
  const isEnabled = Boolean(
    input.update_enabled !== undefined ? input.update_enabled : input.is_enabled
  );
  const rawUrl = (
    input.update_download_url !== undefined
      ? input.update_download_url || ""
      : input.update_url || ""
  ).trim();

  if (!isEnabled) {
    if (rawUrl) {
      const urlValidation = validateExternalDownloadUrl(rawUrl);
      if (!urlValidation.isValid) {
        return {
          isValid: false,
          error: urlValidation.error || "Please enter a valid HTTPS URL.",
          cleanUrl: rawUrl,
          isEnabled: false,
        };
      }
    }
    return { isValid: true, cleanUrl: rawUrl, isEnabled: false };
  }

  // When enabled, URL is strictly required and must be valid HTTPS
  if (!rawUrl) {
    return {
      isValid: false,
      error:
        "Update APK download URL is required when the update button is enabled.",
      cleanUrl: "",
      isEnabled: true,
    };
  }

  const urlValidation = validateExternalDownloadUrl(rawUrl);
  if (!urlValidation.isValid) {
    return {
      isValid: false,
      error:
        urlValidation.error ||
        "Please enter a valid HTTPS download URL (MediaFire, Google Drive, Dropbox, etc.).",
      cleanUrl: rawUrl,
      isEnabled: true,
    };
  }

  return { isValid: true, cleanUrl: rawUrl, isEnabled: true };
}

/**
 * Public server helper: Safely retrieves the single update settings row (ID 1)
 * with resilient fallback if Supabase is offline, RLS blocks anon, or table is uninitialized.
 */
export async function getPublicAppUpdateSettings(): Promise<AppUpdateSettings> {
  try {
    // 1. Try public server Supabase client first (bound by anon RLS)
    const supabase = createPublicServerSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from("app_update_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (!error && data) {
        return normalizeAppUpdateSettings(data);
      }
    }

    // 2. Server-side fallback: If anon SELECT was blocked by Supabase RLS (e.g. migration not run yet),
    // safely read the public settings row using the server environment (Node.js runtime only)
    const serviceKey = readCleanEnv("SUPABASE_SERVICE_ROLE_KEY");
    const url =
      readCleanEnv("SUPABASE_URL") || readCleanEnv("NEXT_PUBLIC_SUPABASE_URL");

    if (serviceKey && url) {
      const { createClient } = await import("@supabase/supabase-js");
      const srvClient = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: srvData } = await srvClient
        .from("app_update_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (srvData) {
        return normalizeAppUpdateSettings(srvData);
      }
    }

    return { ...DEFAULT_APP_UPDATE_SETTINGS };
  } catch {
    return { ...DEFAULT_APP_UPDATE_SETTINGS };
  }
}
