import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readCleanEnv } from "@/lib/admin-cookie";
import {
  createResilientServerFetch,
  type TransportErrorTracker,
} from "@/lib/server-fetch";

/**
 * Creates a stateless server-side Supabase client with the public anon key
 * strictly bound by Row Level Security for public endpoints (homepage, download redirect, visit ping).
 */
export function createPublicServerSupabase(
  tracker?: TransportErrorTracker
): SupabaseClient | null {
  const url =
    readCleanEnv("NEXT_PUBLIC_SUPABASE_URL") || readCleanEnv("SUPABASE_URL");
  const anonKey = readCleanEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anonKey) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
  } catch {
    return null;
  }

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: createResilientServerFetch(tracker) },
  });
}
