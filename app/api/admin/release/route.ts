import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  classifyDbFailure,
  formatErrorDetails,
  verifyAdminRequest,
  type AdminAuthResult,
  type TransportErrorTracker,
} from "@/lib/supabase-admin-auth";
import { validateExternalDownloadUrl } from "@/lib/url-validator";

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

// GET /api/admin/release - List all APK releases for verified admin
export async function GET(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    const { data: releases, error } = await auth.supabase
      .from("releases")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      const failure = classifyDbFailure(error, tracker, "releases");
      return NextResponse.json(
        { error: failure.message, ...(failure.cause ? { cause: failure.cause } : {}) },
        { status: failure.status }
      );
    }

    return NextResponse.json({ releases: releases || [] });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatErrorDetails(err) || "Failed to load APK releases" },
      { status: 500 }
    );
  }
}

// POST /api/admin/release - Create or update a universal external APK release
export async function POST(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    const { supabase } = auth;
    const body = await request.json();

    const id = body.id ? String(body.id).trim() : null;
    const versionName = body.version_name ? String(body.version_name).trim() : "";
    const versionNumber = body.version ? String(body.version).trim() : "";
    const downloadUrl = body.download_url ? String(body.download_url).trim() : "";
    const releaseNotes = body.release_notes ? String(body.release_notes).trim() : "";
    const shouldActivate = Boolean(body.is_active);

    if (!versionNumber) {
      return NextResponse.json(
        { error: "Please enter a version number (e.g. 1.0.2)." },
        { status: 400 }
      );
    }

    if (!downloadUrl) {
      return NextResponse.json(
        { error: "Please enter an external download URL." },
        { status: 400 }
      );
    }

    const validation = validateExternalDownloadUrl(downloadUrl);
    if (!validation.isValid) {
      return NextResponse.json(
        {
          error:
            validation.error ||
            "Invalid download URL. Please enter a valid HTTPS URL (e.g. MediaFire, Google Drive, Dropbox, or direct HTTPS link).",
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();

    if (id) {
      let updateResult = await supabase
        .from("releases")
        .update({
          version: versionNumber,
          version_name: versionName || null,
          download_url: downloadUrl,
          file_path: downloadUrl,
          release_notes: releaseNotes || null,
          is_active: shouldActivate,
          updated_at: nowIso,
        })
        .eq("id", id)
        .select()
        .single();

      if (
        updateResult.error &&
        (updateResult.error.code === "42703" || updateResult.error.code === "PGRST204")
      ) {
        updateResult = await supabase
          .from("releases")
          .update({
            version: versionNumber,
            download_url: downloadUrl,
            file_path: downloadUrl,
            release_notes: releaseNotes || null,
            is_active: shouldActivate,
          })
          .eq("id", id)
          .select()
          .single();

        if (
          updateResult.error &&
          (updateResult.error.code === "42703" || updateResult.error.code === "PGRST204")
        ) {
          updateResult = await supabase
            .from("releases")
            .update({
              version: versionNumber,
              file_path: downloadUrl,
              release_notes: releaseNotes || null,
              is_active: shouldActivate,
            })
            .eq("id", id)
            .select()
            .single();
        }
      }

      if (updateResult.error) {
        const failure = classifyDbFailure(updateResult.error, tracker, "releases");
        return NextResponse.json({ error: failure.message }, { status: failure.status });
      }

      if (shouldActivate) {
        await supabase
          .from("releases")
          .update({ is_active: false })
          .neq("id", id)
          .eq("is_active", true);
      }

      revalidatePath("/");
      revalidatePath("/api/download");

      return NextResponse.json({
        success: true,
        message: `✓ Release ${versionNumber} updated successfully${
          shouldActivate
            ? " and activated! All download buttons now use this URL."
            : "."
        }`,
        release: updateResult.data,
      });
    }

    let insertResult = await supabase
      .from("releases")
      .insert({
        version: versionNumber,
        version_name: versionName || null,
        download_url: downloadUrl,
        file_path: downloadUrl,
        release_notes: releaseNotes || null,
        is_active: shouldActivate,
        updated_at: nowIso,
      })
      .select()
      .single();

    if (
      insertResult.error &&
      (insertResult.error.code === "42703" || insertResult.error.code === "PGRST204")
    ) {
      insertResult = await supabase
        .from("releases")
        .insert({
          version: versionNumber,
          download_url: downloadUrl,
          file_path: downloadUrl,
          release_notes: releaseNotes || null,
          is_active: shouldActivate,
        })
        .select()
        .single();

      if (
        insertResult.error &&
        (insertResult.error.code === "42703" || insertResult.error.code === "PGRST204")
      ) {
        insertResult = await supabase
          .from("releases")
          .insert({
            version: versionNumber,
            file_path: downloadUrl,
            release_notes: releaseNotes || null,
            is_active: shouldActivate,
          })
          .select()
          .single();
      }
    }

    if (insertResult.error) {
      const failure = classifyDbFailure(insertResult.error, tracker, "releases");
      return NextResponse.json(
        {
          error: `${failure.message} (Previous active release remains safe.)`,
        },
        { status: failure.status }
      );
    }

    const newRelease = insertResult.data;

    if (shouldActivate && newRelease?.id) {
      await supabase
        .from("releases")
        .update({ is_active: false })
        .neq("id", newRelease.id)
        .eq("is_active", true);
    }

    revalidatePath("/");
    revalidatePath("/api/download");

    return NextResponse.json({
      success: true,
      message: shouldActivate
        ? `✓ Release ${versionNumber} saved and activated! All website download buttons now point to this URL.`
        : `✓ Release ${versionNumber} saved (inactive). You can activate it when ready.`,
      release: newRelease,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatErrorDetails(err) || "Failed to save release" },
      { status: 500 }
    );
  }
}

// PATCH /api/admin/release - Activate or deactivate an APK release
export async function PATCH(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorResponse(auth);
    }

    const { supabase } = auth;
    const body = await request.json();
    const id = body.id ? String(body.id).trim() : null;
    const makeActive = Boolean(body.is_active);

    if (!id) {
      return NextResponse.json({ error: "Release ID is required." }, { status: 400 });
    }

    if (makeActive) {
      let activateResult = await supabase
        .from("releases")
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq("id", id);

      if (
        activateResult.error &&
        (activateResult.error.code === "42703" ||
          activateResult.error.code === "PGRST204")
      ) {
        activateResult = await supabase
          .from("releases")
          .update({ is_active: true })
          .eq("id", id);
      }

      if (activateResult.error) {
        const failure = classifyDbFailure(activateResult.error, tracker, "releases");
        return NextResponse.json({ error: failure.message }, { status: failure.status });
      }

      await supabase
        .from("releases")
        .update({ is_active: false })
        .neq("id", id)
        .eq("is_active", true);
    } else {
      const { error } = await supabase
        .from("releases")
        .update({ is_active: false })
        .eq("id", id);

      if (error) {
        const failure = classifyDbFailure(error, tracker, "releases");
        return NextResponse.json({ error: failure.message }, { status: failure.status });
      }
    }

    revalidatePath("/");
    revalidatePath("/api/download");

    return NextResponse.json({
      success: true,
      id,
      is_active: makeActive,
      message: makeActive
        ? "✓ Release activated! Website download buttons are now pointing to this URL."
        : "Release deactivated.",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatErrorDetails(err) || "Failed to update release" },
      { status: 500 }
    );
  }
}
