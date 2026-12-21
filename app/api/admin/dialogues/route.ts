import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  classifyDbFailure,
  extractErrorDiagnostics,
  formatErrorDetails,
  verifyAdminRequest,
  type AdminAuthResult,
  type TransportErrorTracker,
} from "@/lib/supabase-admin-auth";
import { validateExternalDownloadUrl } from "@/lib/url-validator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toAuthErrorJson(auth: Extract<AdminAuthResult, { error: string }>) {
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

function toDbErrorJson(
  error: {
    code?: string;
    message: string;
    details?: string | null;
    hint?: string | null;
  },
  tracker: TransportErrorTracker
) {
  const failure = classifyDbFailure(error, tracker, "dialogue_packs");
  return NextResponse.json(
    {
      error: failure.message,
      code: error.code || null,
      ...(failure.transportError ? { transportError: true } : {}),
      ...(failure.cause ? { cause: failure.cause } : {}),
    },
    { status: failure.status }
  );
}

function toCatchErrorJson(err: unknown, fallback: string) {
  const { message, cause } = extractErrorDiagnostics(err);
  const full = formatErrorDetails(err) || fallback;
  const isTransport = /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|network/i.test(full);
  return NextResponse.json(
    {
      error: full,
      ...(isTransport ? { transportError: true } : {}),
      ...(cause ? { cause } : message ? { cause: message } : {}),
    },
    { status: isTransport ? 503 : 500 }
  );
}

function validateCoverUrl(raw?: unknown): { valid: boolean; value: string | null; error?: string } {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return { valid: true, value: null };

  const res = validateExternalDownloadUrl(trimmed);
  if (!res.isValid) {
    return {
      valid: false,
      value: null,
      error: `Cover image URL must be a valid public HTTPS link: ${res.error}`,
    };
  }
  return { valid: true, value: res.url || trimmed };
}

// GET /api/admin/dialogues - List all dialogue packs (including unpublished & archived)
export async function GET(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorJson(auth);
    }

    const { data, error } = await auth.supabase
      .from("dialogue_packs")
      .select("*")
      .order("release_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      return toDbErrorJson(error, tracker);
    }

    return NextResponse.json({ packs: data || [] });
  } catch (err: unknown) {
    return toCatchErrorJson(err, "Failed to load dialogue packs");
  }
}

// POST /api/admin/dialogues - Create a new dialogue pack (always preserves older packs)
export async function POST(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorJson(auth);
    }

    const body = await request.json();

    const title = String(body?.title || "").trim();
    const shortDescription = String(body?.short_description || "").trim();
    const detailedDescription = String(body?.detailed_description || "").trim() || null;
    const version = String(body?.version || "").trim();
    const releaseDate =
      String(body?.release_date || "").trim() ||
      new Date().toISOString().slice(0, 10);
    const downloadType =
      body?.download_type === "uploaded_zip" ? "uploaded_zip" : "external_link";
    const rawDownloadUrl = String(body?.download_url || "").trim();
    const rawFileSize = body?.file_size;
    const fileSize =
      rawFileSize !== null &&
      rawFileSize !== undefined &&
      rawFileSize !== "" &&
      Number.isFinite(Number(rawFileSize)) &&
      Number(rawFileSize) > 0
        ? Math.round(Number(rawFileSize))
        : null;
    const isPublished = body?.is_published !== false;

    if (!title) {
      return NextResponse.json(
        { error: "Dialogue pack title is required." },
        { status: 400 }
      );
    }
    if (!shortDescription) {
      return NextResponse.json(
        { error: "Short description is required." },
        { status: 400 }
      );
    }
    if (!version) {
      return NextResponse.json(
        { error: "Version is required (e.g. 1.0)." },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
      return NextResponse.json(
        { error: "Release date must use YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    const urlValidation = validateExternalDownloadUrl(rawDownloadUrl);
    if (!urlValidation.isValid) {
      return NextResponse.json(
        {
          error:
            urlValidation.error ||
            "Please enter a valid HTTPS download URL or complete uploading your ZIP.",
        },
        { status: 400 }
      );
    }

    const coverCheck = validateCoverUrl(body?.cover_image_url);
    if (!coverCheck.valid) {
      return NextResponse.json({ error: coverCheck.error }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from("dialogue_packs")
      .insert({
        title,
        short_description: shortDescription,
        detailed_description: detailedDescription,
        version,
        release_date: releaseDate,
        download_type: downloadType,
        download_url: rawDownloadUrl, // preserve exact URL without rewriting
        file_size: fileSize,
        cover_image_url: coverCheck.value,
        is_published: isPublished,
        is_archived: false,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return toDbErrorJson(error, tracker);
    }

    revalidatePath("/");

    return NextResponse.json({
      success: true,
      message: `Dialogue pack "${title}" saved successfully.`,
      pack: data,
    });
  } catch (err: unknown) {
    return toCatchErrorJson(err, "Failed to save dialogue pack");
  }
}

// PATCH /api/admin/dialogues - Update pack metadata, description only, or publish/archive status
export async function PATCH(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorJson(auth);
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    const mode = String(body?.mode || "full").trim();

    if (!id) {
      return NextResponse.json(
        { error: "Dialogue pack ID is required." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();

    if (mode === "status") {
      const updates: Record<string, unknown> = { updated_at: nowIso };
      if (typeof body.is_published === "boolean") {
        updates.is_published = body.is_published;
      }
      if (typeof body.is_archived === "boolean") {
        updates.is_archived = body.is_archived;
        if (body.is_archived) {
          updates.is_published = false;
        }
      }

      const { data, error } = await auth.supabase
        .from("dialogue_packs")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return toDbErrorJson(error, tracker);
      }

      revalidatePath("/");
      revalidatePath(`/api/dialogues/${id}/download`);

      return NextResponse.json({ success: true, pack: data });
    }

    // Both "description" mode and "full" mode validate title, short_description, version, release_date
    const title = String(body?.title || "").trim();
    const shortDescription = String(body?.short_description || "").trim();
    const detailedDescription = String(body?.detailed_description || "").trim() || null;
    const version = String(body?.version || "").trim();
    const releaseDate = String(body?.release_date || "").trim();

    if (!title || !shortDescription || !version) {
      return NextResponse.json(
        { error: "Title, short description, and version are required." },
        { status: 400 }
      );
    }

    if (releaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
      return NextResponse.json(
        { error: "Release date must use YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    const coverCheck = validateCoverUrl(body?.cover_image_url);
    if (!coverCheck.valid) {
      return NextResponse.json({ error: coverCheck.error }, { status: 400 });
    }

    const updates: Record<string, unknown> = {
      title,
      short_description: shortDescription,
      detailed_description: detailedDescription,
      version,
      cover_image_url: coverCheck.value,
      updated_at: nowIso,
    };

    if (releaseDate) {
      updates.release_date = releaseDate;
    }
    if (typeof body.is_published === "boolean") {
      updates.is_published = body.is_published;
    }
    if (typeof body.is_archived === "boolean") {
      updates.is_archived = body.is_archived;
    }

    if (mode !== "description") {
      // Full edit also updates download source / URL / size
      const rawDownloadUrl = String(body?.download_url || "").trim();
      const urlValidation = validateExternalDownloadUrl(rawDownloadUrl);
      if (!urlValidation.isValid) {
        return NextResponse.json(
          {
            error:
              urlValidation.error ||
              "Please enter a valid HTTPS download URL.",
          },
          { status: 400 }
        );
      }

      updates.download_type =
        body?.download_type === "uploaded_zip" ? "uploaded_zip" : "external_link";
      updates.download_url = rawDownloadUrl;

      if (body?.file_size !== undefined) {
        const sizeNum = Number(body.file_size);
        updates.file_size =
          body.file_size !== null &&
          body.file_size !== "" &&
          Number.isFinite(sizeNum) &&
          sizeNum > 0
            ? Math.round(sizeNum)
            : null;
      }
    }

    const { data, error } = await auth.supabase
      .from("dialogue_packs")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return toDbErrorJson(error, tracker);
    }

    revalidatePath("/");
    revalidatePath(`/api/dialogues/${id}/download`);

    return NextResponse.json({
      success: true,
      message:
        mode === "description"
          ? `Description updated for "${title}". Existing download link preserved.`
          : `Dialogue pack "${title}" updated successfully.`,
      pack: data,
    });
  } catch (err: unknown) {
    return toCatchErrorJson(err, "Failed to update dialogue pack");
  }
}

// DELETE /api/admin/dialogues - Optional explicit delete (admin only via RLS)
export async function DELETE(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return toAuthErrorJson(auth);
    }

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Dialogue pack ID is required." },
        { status: 400 }
      );
    }

    const { error } = await auth.supabase
      .from("dialogue_packs")
      .delete()
      .eq("id", id);

    if (error) {
      return toDbErrorJson(error, tracker);
    }

    revalidatePath("/");
    revalidatePath(`/api/dialogues/${id}/download`);

    return NextResponse.json({ success: true, id });
  } catch (err: unknown) {
    return toCatchErrorJson(err, "Failed to delete dialogue pack");
  }
}
