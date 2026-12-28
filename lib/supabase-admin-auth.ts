import {websiteUrl} from "@/lib/website-project";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readCleanEnv } from "@/lib/admin-cookie";
import { verifyAdminSessionRequest } from "@/lib/admin-session";
import {
  createResilientServerFetch,
  extractErrorDiagnostics,
  formatErrorDetails,
  type TransportErrorTracker,
} from "@/lib/server-fetch";

export type { TransportErrorTracker };
export { extractErrorDiagnostics, formatErrorDetails };

export type AdminAuthResult =
  | {
      adminUsername: string;
      supabase: SupabaseClient;
      csrfToken: string;
    }
  | {
      error: string;
      status: number;
      transportError?: boolean;
      expired?: boolean;
      cause?: string;
    };

function isPublishableOrAnonKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  const parts = key.split(".");
  if (parts.length === 3 && parts[1]) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      ) as { role?: unknown };
      if (payload?.role === "anon") return true;
    } catch {
      // Non-JWT key format (e.g. sb_secret_...)
    }
  }
  return false;
}

/**
 * Initializes the privileged Supabase service-role client strictly on the server.
 * Never call without verifying the admin HTTP-only session cookie first.
 */
export function createServiceRoleSupabase(
  tracker?: TransportErrorTracker
): { client: SupabaseClient } | { error: string; status: number } {
  const url=websiteUrl;
  const serviceRoleKey=readCleanEnv("ACTIVEPAD_ALTERNATIVE_SERVICE_KEY");
  if (!url) {
    return {
      error:
        "Supabase URL is missing. Set NEXT_PUBLIC_SUPABASE_URL (e.g. https://<project>.supabase.co).",
      status: 500,
    };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        error: "Invalid Supabase URL protocol. Must start with https://.",
        status: 500,
      };
    }
  } catch {
    return {
      error:
        "Invalid Supabase URL format. Verify NEXT_PUBLIC_SUPABASE_URL is a valid https://...supabase.co URL.",
      status: 500,
    };
  }

  if (!serviceRoleKey) {
    return {
      error:
        "Server database privilege key missing: configure ACTIVEPAD_ALTERNATIVE_SERVICE_KEY in your server environment variables (.env.local / Vercel).",
      status: 500,
    };
  }

  if (isPublishableOrAnonKey(serviceRoleKey)) {
    return {
      error:
        "Invalid ACTIVEPAD_ALTERNATIVE_SERVICE_KEY: configured value is an anon/publishable key. Replace it with your secret service_role key from Supabase Dashboard -> Project Settings -> API.",
      status: 500,
    };
  }

  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch: createResilientServerFetch(tracker) },
  });

  return { client };
}

/**
 * Verifies the server-signed HTTP-only admin session cookie (plus CSRF token and
 * same-origin checks on state-changing requests) BEFORE instantiating the server-only
 * Supabase service-role client.
 */
export async function verifyAdminRequest(
  request: Request,
  tracker?: TransportErrorTracker
): Promise<AdminAuthResult> {
  const sessionCheck = verifyAdminSessionRequest(request);
  if (!sessionCheck.ok) {
    return {
      error: sessionCheck.error,
      status: sessionCheck.status,
      expired: sessionCheck.expired,
    };
  }

  const serviceClientResult = createServiceRoleSupabase(tracker);
  if ("error" in serviceClientResult) {
    return {
      error: serviceClientResult.error,
      status: serviceClientResult.status,
    };
  }

  return {
    adminUsername: sessionCheck.session.sub,
    supabase: serviceClientResult.client,
    csrfToken: sessionCheck.session.csrf,
  };
}

export function classifyDbFailure(
  error: {
    code?: string;
    message: string;
    details?: string | null;
    hint?: string | null;
  },
  tracker?: TransportErrorTracker,
  tableName = "dialogue_packs"
): { message: string; status: number; transportError: boolean; cause?: string } {
  const isTransport =
    Boolean(tracker?.lastCause) ||
    (!error.code &&
      /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|network/i.test(error.message));

  if (isTransport) {
    const causeDetail = tracker?.lastCause || error.details || error.message;
    return {
      message: `Database connection error: ${error.message}${
        causeDetail && causeDetail !== error.message
          ? ` (Cause: ${causeDetail})`
          : ""
      }`,
      status: 503,
      transportError: true,
      cause: causeDetail,
    };
  }

  if (error.code === "42P01" || error.code === "PGRST205") {
    return {
      message: `Database table '${tableName}' does not exist yet [${error.code}]: ${error.message}. Run supabase/dialogue_and_visitors_migration.sql in your Supabase SQL Editor.`,
      status: 500,
      transportError: false,
    };
  }

  if (error.code === "42703" || error.code === "PGRST204") {
    return {
      message: `Database schema mismatch on '${tableName}' [${error.code}]: ${error.message}. Run supabase/dialogue_and_visitors_migration.sql in your Supabase SQL Editor so all columns match.`,
      status: 500,
      transportError: false,
    };
  }

  if (error.code === "42501") {
    return {
      message: `Database permission/RLS error [42501]: ${error.message}. Verify ACTIVEPAD_ALTERNATIVE_SERVICE_KEY on the server is a real service_role key (not the anon key) and run supabase/dialogue_and_visitors_migration.sql.`,
      status: 500,
      transportError: false,
    };
  }

  if (
    /invalid api key|jwt|signature|apikey/i.test(error.message) ||
    error.code === "PGRST301"
  ) {
    return {
      message: `Invalid Supabase service key configuration [${
        error.code || "AUTH"
      }]: verify ACTIVEPAD_ALTERNATIVE_SERVICE_KEY matches this Supabase project.`,
      status: 500,
      transportError: false,
    };
  }

  const extra = [error.hint, error.details].filter(Boolean).join(" | ");
  return {
    message: `Database error [${error.code || "ERR"}]: ${error.message}${
      extra ? ` (${extra})` : ""
    }`,
    status: 500,
    transportError: false,
  };
}
