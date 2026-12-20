import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readCleanEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned || undefined;
}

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

function createDeletionServiceClient():
  | { client: SupabaseClient }
  | { error: string; status: number } {
  const url =
    readCleanEnv("NEXT_PUBLIC_SUPABASE_URL") || readCleanEnv("SUPABASE_URL");
  const serviceRoleKey = readCleanEnv("SUPABASE_SERVICE_ROLE_KEY");

  if (!url) {
    return {
      error: "Server configuration error: Supabase URL is missing.",
      status: 500,
    };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        error: "Server configuration error: invalid Supabase URL protocol.",
        status: 500,
      };
    }
  } catch {
    return {
      error: "Server configuration error: invalid Supabase URL format.",
      status: 500,
    };
  }

  if (!serviceRoleKey) {
    return {
      error:
        "Server configuration error: SUPABASE_SERVICE_ROLE_KEY is missing.",
      status: 500,
    };
  }

  if (isPublishableOrAnonKey(serviceRoleKey)) {
    return {
      error:
        "Server configuration error: SUPABASE_SERVICE_ROLE_KEY must not be an anon or publishable key.",
      status: 500,
    };
  }

  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return { client };
}

function isTransportFailure(message?: string): boolean {
  if (!message) return false;
  return /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|network/i.test(message);
}

// POST /api/account/delete - Permanently delete verified user's account data and Auth record
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization") || "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return NextResponse.json(
        {
          error:
            "Missing verification token. Please verify your email code before requesting deletion.",
        },
        { status: 401 }
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return NextResponse.json(
        {
          error:
            "Invalid verification token. Please verify your email code again.",
        },
        { status: 401 }
      );
    }

    const serviceResult = createDeletionServiceClient();
    if ("error" in serviceResult) {
      return NextResponse.json(
        { error: serviceResult.error },
        { status: serviceResult.status }
      );
    }

    const serviceClient = serviceResult.client;

    // 1. Verify the Bearer JWT server-side; never trust userId or email from request body
    const { data: userData, error: userError } =
      await serviceClient.auth.getUser(token);

    if (userError || !userData?.user?.id) {
      const isTransport = isTransportFailure(userError?.message);
      return NextResponse.json(
        {
          error: isTransport
            ? "Temporary network error while verifying your session. Please try again."
            : "Your verification session is invalid or expired. Please request a new code and try again.",
        },
        { status: isTransport ? 503 : 401 }
      );
    }

    const verifiedUserId = userData.user.id;
    const verifiedEmail = (userData.user.email || "").trim().toLowerCase();

    if (!verifiedEmail) {
      return NextResponse.json(
        {
          error:
            "No verified email address is associated with this account.",
        },
        { status: 400 }
      );
    }

    // 2. Run existing server-side cleanup RPC before deleting Auth user
    const { error: rpcError } = await serviceClient.rpc(
      "delete_user_account_data",
      {
        p_user_id: verifiedUserId,
        p_email: verifiedEmail,
      }
    );

    if (rpcError) {
      const isTransport =
        !rpcError.code && isTransportFailure(rpcError.message);
      return NextResponse.json(
        {
          error:
            "Could not clean up account data, so your account was not deleted. Please try again.",
          ...(isTransport ? { retryable: true } : {}),
        },
        { status: isTransport ? 503 : 500 }
      );
    }

    // 3. Only after successful cleanup, permanently delete the Supabase Auth user
    const { error: deleteError } =
      await serviceClient.auth.admin.deleteUser(verifiedUserId);

    if (deleteError) {
      const isTransport = isTransportFailure(deleteError.message);
      return NextResponse.json(
        {
          error:
            "Account data was cleaned up, but final login removal failed. Please click Delete again to retry.",
          retryable: true,
        },
        { status: isTransport ? 503 : 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Your Activepad Max account and associated personal data have been permanently deleted.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "";
    return NextResponse.json(
      {
        error:
          message && !/key|secret|token|bearer/i.test(message)
            ? `Unexpected server error: ${message}`
            : "Unexpected server error while processing account deletion. Please try again.",
      },
      { status: 500 }
    );
  }
}
