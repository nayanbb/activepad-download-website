import { NextResponse } from "next/server";
import {
  classifyDbFailure,
  formatErrorDetails,
  verifyAdminRequest,
  type AdminAuthResult,
  type TransportErrorTracker,
} from "@/lib/supabase-admin-auth";
import {
  DEFAULT_MANDATORY_UPDATE_SETTINGS,
  normalizeMandatoryUpdateSettings,
  validateMandatoryUpdateInput,
} from "@/lib/mandatory-update-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toAuthErrorResponse(
  auth: Extract<AdminAuthResult, { error: string }>
) {
  return NextResponse.json(
    {
      error: auth.error,
      ...(auth.expired ? { expired: true } : {}),
      ...(auth.transportError ? { transportError: true } : {}),
      ...(auth.cause ? { cause: auth.cause } : {}),
    },
    { status: auth.status }
  );
}

// GET /api/admin/mandatory-update - Load Force Update settings for Android app
export async function GET(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    let { data, error } = await auth.supabase
      .from("mandatory_app_update")
      .select(
        "id, update_enabled, update_message, update_url, minimum_supported_version_code, latest_version_name, latest_version_code, updated_at"
      )
      .eq("id", "current")
      .maybeSingle();

    if (error) {
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        error.message.includes("does not exist") ||
        error.message.includes("schema cache")
      ) {
        return NextResponse.json({
          settings: DEFAULT_MANDATORY_UPDATE_SETTINGS,
          tableMissing: true,
          hint: "Table 'mandatory_app_update' not found. Run supabase/mandatory_app_update_migration.sql in Supabase SQL Editor.",
        });
      }

      const failure = classifyDbFailure(error, tracker, "mandatory_app_update");
      return NextResponse.json(
        {
          error: failure.message,
          ...(failure.cause ? { cause: failure.cause } : {}),
        },
        { status: failure.status }
      );
    }

    if (!data) {
      const initRes = await auth.supabase
        .from("mandatory_app_update")
        .insert({
          id: "current",
          update_enabled: DEFAULT_MANDATORY_UPDATE_SETTINGS.update_enabled,
          update_message: DEFAULT_MANDATORY_UPDATE_SETTINGS.update_message,
          update_url: DEFAULT_MANDATORY_UPDATE_SETTINGS.update_url,
          minimum_supported_version_code:
            DEFAULT_MANDATORY_UPDATE_SETTINGS.minimum_supported_version_code,
          latest_version_name:
            DEFAULT_MANDATORY_UPDATE_SETTINGS.latest_version_name,
          latest_version_code:
            DEFAULT_MANDATORY_UPDATE_SETTINGS.latest_version_code,
          updated_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (!initRes.error && initRes.data) {
        data = initRes.data;
      }
    }

    return NextResponse.json({
      settings: normalizeMandatoryUpdateSettings(data),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          formatErrorDetails(err) || "Failed to load Force Update settings.",
      },
      { status: 500 }
    );
  }
}

// POST /api/admin/mandatory-update - Save Force Update settings for Android app
export async function POST(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    const body = await request.json().catch(() => ({}));
    const validation = validateMandatoryUpdateInput(body);
    if (!validation.isValid || !validation.data) {
      return NextResponse.json(
        { error: validation.error || "Invalid Force Update settings." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await auth.supabase
      .from("mandatory_app_update")
      .upsert(
        {
          id: "current",
          ...validation.data,
          updated_at: nowIso,
        },
        { onConflict: "id" }
      )
      .select(
        "id, update_enabled, update_message, update_url, minimum_supported_version_code, latest_version_name, latest_version_code, updated_at"
      )
      .single();

    if (error) {
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        error.message.includes("does not exist") ||
        error.message.includes("schema cache")
      ) {
        return NextResponse.json(
          {
            error:
              "Table 'mandatory_app_update' does not exist yet. Run supabase/mandatory_app_update_migration.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }

      const failure = classifyDbFailure(error, tracker, "mandatory_app_update");
      return NextResponse.json(
        {
          error: failure.message,
          ...(failure.cause ? { cause: failure.cause } : {}),
        },
        { status: failure.status }
      );
    }

    const normalized = normalizeMandatoryUpdateSettings(data);
    return NextResponse.json({
      success: true,
      settings: normalized,
      message: normalized.update_enabled
        ? `Force Update is ON (apps with versionCode < ${normalized.minimum_supported_version_code} will be required to update).`
        : "Force Update is OFF (all app versions can open normally).",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          formatErrorDetails(err) || "Failed to save Force Update settings.",
      },
      { status: 500 }
    );
  }
}
