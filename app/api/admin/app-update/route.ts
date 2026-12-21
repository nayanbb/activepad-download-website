import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  classifyDbFailure,
  formatErrorDetails,
  verifyAdminRequest,
  type AdminAuthResult,
  type TransportErrorTracker,
} from "@/lib/supabase-admin-auth";
import {
  DEFAULT_APP_UPDATE_SETTINGS,
  normalizeAppUpdateSettings,
  validateAppUpdateSettingsInput,
  type AppUpdateSettings,
} from "@/lib/app-update-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toAuthErrorResponse(auth: Extract<AdminAuthResult, { error: string }>) {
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

// GET /api/admin/app-update - Load current update settings (ID 1)
export async function GET(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    // 1. Query the single settings row with ID 1
    let { data, error } = await auth.supabase
      .from("app_update_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        error.message.includes("does not exist") ||
        error.message.includes("schema cache")
      ) {
        return NextResponse.json({
          settings: DEFAULT_APP_UPDATE_SETTINGS,
          tableMissing: true,
          hint: "Table 'app_update_settings' not found. Run supabase/app_update_management_migration.sql in Supabase SQL Editor.",
        });
      }

      const failure = classifyDbFailure(error, tracker, "app_update_settings");
      return NextResponse.json(
        { error: failure.message, ...(failure.cause ? { cause: failure.cause } : {}) },
        { status: failure.status }
      );
    }

    // 2. If row 1 is missing, auto-initialize it
    if (!data) {
      const initRes = await auth.supabase
        .from("app_update_settings")
        .insert({
          id: 1,
          update_enabled: false,
          update_download_url: null,
          updated_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (!initRes.error && initRes.data) {
        data = initRes.data;
      }
    }

    const settings: AppUpdateSettings = normalizeAppUpdateSettings(data);
    return NextResponse.json({ settings });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatErrorDetails(err) || "Failed to load update settings." },
      { status: 500 }
    );
  }
}

// POST /api/admin/app-update - Save update settings (ID 1)
export async function POST(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    const body = await request.json();
    const validation = validateAppUpdateSettingsInput(body);

    if (!validation.isValid) {
      return NextResponse.json(
        { error: validation.error || "Invalid update settings input." },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      update_enabled: validation.isEnabled,
      update_download_url: validation.cleanUrl || null,
      updated_at: new Date().toISOString(),
    };

    // 1. Try updating row id = 1
    let { data, error } = await auth.supabase
      .from("app_update_settings")
      .update(updatePayload)
      .eq("id", 1)
      .select()
      .maybeSingle();

    // 2. If row 1 did not exist yet, insert it
    if (!data && !error) {
      const insertRes = await auth.supabase
        .from("app_update_settings")
        .insert({ id: 1, ...updatePayload })
        .select()
        .maybeSingle();
      data = insertRes.data;
      error = insertRes.error;
    }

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
              "Database table 'app_update_settings' does not exist yet. Please run supabase/app_update_management_migration.sql in your Supabase SQL Editor once, then click Save again.",
          },
          { status: 400 }
        );
      }

      const failure = classifyDbFailure(error, tracker, "app_update_settings");
      return NextResponse.json(
        { error: failure.message, ...(failure.cause ? { cause: failure.cause } : {}) },
        { status: failure.status }
      );
    }

    // Invalidate homepage cache so changes reflect immediately
    try {
      revalidatePath("/");
    } catch (revalidateErr) {
      console.warn("Revalidate path / warning:", revalidateErr);
    }

    const normalized = normalizeAppUpdateSettings(data);

    return NextResponse.json({
      success: true,
      settings: normalized,
      message: validation.isEnabled
        ? "✓ Update APK button is now ENABLED on the public website."
        : "✓ Update APK button is now DISABLED (hidden from the public website).",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatErrorDetails(err) || "Failed to save update settings." },
      { status: 500 }
    );
  }
}
