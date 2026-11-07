import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import {
  isValidExternalDownloadUrl,
  validateExternalDownloadUrl,
} from "@/lib/url-validator";

export const dynamic = "force-dynamic";

function getSupabase(token?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: token
      ? {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      : undefined,
  });
}

async function verifyAdmin(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: "Missing authentication bearer token", status: 401 };
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    return { error: "Empty token", status: 401 };
  }

  const supabase = getSupabase(token);
  if (!supabase) {
    return { error: "Supabase configuration missing", status: 500 };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    return {
      error: `Unauthorized: ${error?.message || "Invalid or expired session"}`,
      status: 401,
    };
  }

  return { user, supabase };
}

// GET /api/admin/release - List all releases for admin
export async function GET(request: Request) {
  try {
    const auth = await verifyAdmin(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { supabase } = auth;
    const { data: releases, error } = await supabase
      .from("releases")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Database error: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ releases: releases || [] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/admin/release - Create or update a release
export async function POST(request: Request) {
  try {
    const auth = await verifyAdmin(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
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
        { error: "Version number is required (e.g. 1.0.1)." },
        { status: 400 }
      );
    }

    if (!downloadUrl) {
      return NextResponse.json(
        { error: "External download URL is required." },
        { status: 400 }
      );
    }

    const validation = validateExternalDownloadUrl(downloadUrl);
    if (!validation.isValid) {
      return NextResponse.json(
        {
          error:
            validation.error ||
            "Invalid download link. Please enter a valid HTTPS URL (e.g. MediaFire, Google Drive, Dropbox, or direct HTTPS link).",
        },
        { status: 400 }
      );
    }

    // Try saving with new columns first; if not present yet, fall back gracefully
    const nowIso = new Date().toISOString();

    if (id) {
      // --- UPDATE EXISTING RELEASE ---
      let updateResult = await supabase
        .from("releases")
        .update({
          version: versionNumber,
          version_name: versionName || null,
          download_url: downloadUrl,
          file_path: downloadUrl, // keep file_path in sync for legacy compatibility
          release_notes: releaseNotes || null,
          is_active: shouldActivate,
          updated_at: nowIso,
        })
        .eq("id", id)
        .select()
        .single();

      // If column does not exist (code 42703), retry with baseline columns
      if (updateResult.error && updateResult.error.code === "42703") {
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

      if (updateResult.error) {
        return NextResponse.json(
          { error: `Failed to update release: ${updateResult.error.message}` },
          { status: 500 }
        );
      }

      // If activated, safely deactivate all other releases
      if (shouldActivate) {
        await supabase
          .from("releases")
          .update({ is_active: false })
          .neq("id", id)
          .eq("is_active", true);
      }

      // Revalidate homepage and download caches
      revalidatePath("/");
      revalidatePath("/api/download");

      return NextResponse.json({
        success: true,
        message: "Release updated successfully.",
        release: updateResult.data,
      });
    } else {
      // --- CREATE NEW RELEASE ---
      // Insert new release first (so previous release remains active if insert fails)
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

      // Fallback if migration columns do not exist yet
      if (insertResult.error && insertResult.error.code === "42703") {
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

      if (insertResult.error) {
        return NextResponse.json(
          {
            error: `Failed to create release: ${insertResult.error.message}. Previous active release remains safe.`,
          },
          { status: 500 }
        );
      }

      const newRelease = insertResult.data;

      // Deactivate older releases only now that new release is safely inserted and active
      if (shouldActivate && newRelease?.id) {
        await supabase
          .from("releases")
          .update({ is_active: false })
          .neq("id", newRelease.id)
          .eq("is_active", true);
      }

      // Revalidate homepage and download caches
      revalidatePath("/");
      revalidatePath("/api/download");

      return NextResponse.json({
        success: true,
        message: "New release created and saved successfully.",
        release: newRelease,
      });
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PATCH /api/admin/release - Toggle release activation
export async function PATCH(request: Request) {
  try {
    const auth = await verifyAdmin(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { supabase } = auth;
    const body = await request.json();
    const id = body.id ? String(body.id).trim() : null;
    const makeActive = Boolean(body.is_active);

    if (!id) {
      return NextResponse.json({ error: "Release ID is required." }, { status: 400 });
    }

    if (makeActive) {
      // Activate this release
      const { error: activateError } = await supabase
        .from("releases")
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq("id", id);

      if (activateError) {
        // Fallback without updated_at if column not yet added
        const { error: retryError } = await supabase
          .from("releases")
          .update({ is_active: true })
          .eq("id", id);
        if (retryError) {
          return NextResponse.json(
            { error: `Activation failed: ${retryError.message}` },
            { status: 500 }
          );
        }
      }

      // Deactivate all other releases
      await supabase
        .from("releases")
        .update({ is_active: false })
        .neq("id", id)
        .eq("is_active", true);
    } else {
      // Deactivating
      await supabase
        .from("releases")
        .update({ is_active: false })
        .eq("id", id);
    }

    revalidatePath("/");
    revalidatePath("/api/download");

    return NextResponse.json({ success: true, id, is_active: makeActive });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

