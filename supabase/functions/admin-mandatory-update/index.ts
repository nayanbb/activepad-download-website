import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const SELECT_FIELDS =
  "update_enabled, update_message, update_url, minimum_supported_version_code, latest_version_name, latest_version_code, updated_at";

const DEFAULT_MESSAGE =
  "A new version of Activepad Max is available. Please update to continue using the application.";
const DEFAULT_URL = "https://activepad-website.vercel.app";

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function getEnvOrThrow(name: string): string {
  const val = Deno.env.get(name)?.trim();
  if (!val) {
    throw new HttpError(500, `Missing required server secret: ${name}`);
  }
  return val;
}

function isValidHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function parsePositiveInt(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) {
    throw new HttpError(
      400,
      `${fieldName} must be a positive integer (>= 1).`,
    );
  }
  return num;
}

async function authenticateAdmin(req: Request): Promise<{
  email: string;
  serviceClient: SupabaseClient;
}> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Missing user authorization token.");
  }

  const supabaseUrl = getEnvOrThrow("SUPABASE_URL");
  const supabaseAnonKey = getEnvOrThrow("SUPABASE_ANON_KEY");
  const serviceRoleKey = getEnvOrThrow("SUPABASE_SERVICE_ROLE_KEY");

  // Verify caller JWT using the anon client + incoming Authorization header
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user) {
    throw new HttpError(401, "Invalid or expired Supabase session.");
  }

  const email = (data.user.email ?? "").trim().toLowerCase();
  const allowedAdmins = (
    Deno.env.get("ADMIN_EMAILS") ?? "nayanbhatkhade8530@gmail.com"
  )
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (!email || !allowedAdmins.includes(email)) {
    throw new HttpError(403, "Forbidden: Admin access required.");
  }

  // Service-role client is created strictly on the server after admin verification
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return { email, serviceClient };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const { serviceClient } = await authenticateAdmin(req);

    if (req.method === "GET") {
      const { data, error } = await serviceClient
        .from("mandatory_app_update")
        .select(SELECT_FIELDS)
        .eq("id", "current")
        .maybeSingle();

      if (error) {
        return jsonResponse({ error: error.message }, 500);
      }
      return jsonResponse({ settings: data });
    }

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const updateEnabled = Boolean(body?.update_enabled);
    const updateMessage = String(body?.update_message ?? "").trim();
    const updateUrl = String(body?.update_url ?? "").trim();

    if (updateMessage.length > 1000) {
      return jsonResponse(
        { error: "Update message must be 1000 characters or less." },
        400,
      );
    }

    if (updateUrl && !isValidHttpsUrl(updateUrl)) {
      return jsonResponse(
        { error: "Update URL must be a valid HTTPS link (https://...)." },
        400,
      );
    }

    if (updateEnabled) {
      if (!updateMessage) {
        return jsonResponse(
          { error: "Update message is required when Force Update is ON." },
          400,
        );
      }
      if (!updateUrl || !isValidHttpsUrl(updateUrl)) {
        return jsonResponse(
          {
            error:
              "A valid HTTPS download link is required when Force Update is ON.",
          },
          400,
        );
      }
    }

    // Read existing record so omitted version fields are preserved cleanly
    const { data: existing, error: existingErr } = await serviceClient
      .from("mandatory_app_update")
      .select(
        "minimum_supported_version_code, latest_version_name, latest_version_code",
      )
      .eq("id", "current")
      .maybeSingle();

    if (existingErr) {
      return jsonResponse(
        { error: `Failed to read existing settings: ${existingErr.message}` },
        500,
      );
    }

    const minVersionCode =
      body?.minimum_supported_version_code !== undefined &&
      body?.minimum_supported_version_code !== null &&
      String(body.minimum_supported_version_code).trim() !== ""
        ? parsePositiveInt(
            body.minimum_supported_version_code,
            "minimum_supported_version_code",
          )
        : Number(existing?.minimum_supported_version_code ?? 1);

    if (!Number.isInteger(minVersionCode) || minVersionCode < 1) {
      return jsonResponse(
        {
          error:
            "minimum_supported_version_code must be a positive integer (>= 1).",
        },
        400,
      );
    }

    const latestVersionCode =
      body?.latest_version_code !== undefined &&
      body?.latest_version_code !== null &&
      String(body.latest_version_code).trim() !== ""
        ? Math.max(
            parsePositiveInt(body.latest_version_code, "latest_version_code"),
            minVersionCode,
          )
        : Math.max(Number(existing?.latest_version_code ?? 1), minVersionCode);

    const latestVersionName =
      typeof body?.latest_version_name === "string" &&
      body.latest_version_name.trim()
        ? body.latest_version_name.trim()
        : String(existing?.latest_version_name ?? "1.0.0").trim() || "1.0.0";

    const nowIso = new Date().toISOString();
    const { data: saved, error: saveErr } = await serviceClient
      .from("mandatory_app_update")
      .upsert(
        {
          id: "current",
          update_enabled: updateEnabled,
          update_message: updateMessage || DEFAULT_MESSAGE,
          update_url: updateUrl || DEFAULT_URL,
          minimum_supported_version_code: minVersionCode,
          latest_version_name: latestVersionName,
          latest_version_code: latestVersionCode,
          updated_at: nowIso,
        },
        { onConflict: "id" },
      )
      .select(SELECT_FIELDS)
      .single();

    if (saveErr) {
      return jsonResponse(
        { error: `Failed to save update settings: ${saveErr.message}` },
        500,
      );
    }

    return jsonResponse({ settings: saved });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Internal error" },
      500,
    );
  }
});
