import {countEvent} from "@/lib/website-analytics";
import { NextResponse, after } from "next/server";
import { createPublicServerSupabase } from "@/lib/supabase-public-server";
import { isValidExternalDownloadUrl } from "@/lib/url-validator";
import { renderDialogueUnavailableHtml } from "@/lib/dialogue-packs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const packId = (id || "").trim();

    if (!UUID_REGEX.test(packId)) {
      return new Response(
        renderDialogueUnavailableHtml(
          "Invalid Dialogue Pack Link",
          "The requested dialogue sound pack identifier is invalid."
        ),
        {
          status: 400,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    const supabase = createPublicServerSupabase();
    if (!supabase) {
      return new Response(
        renderDialogueUnavailableHtml(
          "Download Service Unavailable",
          "Supabase configuration is currently missing. Please try again later."
        ),
        {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    const { data: pack, error } = await supabase
      .from("dialogue_packs")
      .select("id, title, download_url, is_published, is_archived")
      .eq("id", packId)
      .eq("is_published", true)
      .eq("is_archived", false)
      .maybeSingle();

    if (error) {
      return new Response(
        renderDialogueUnavailableHtml(
          "Download Unavailable",
          `Could not retrieve this dialogue pack right now (${error.message}).`
        ),
        {
          status: 500,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    const downloadUrl = (pack?.download_url || "").trim();
    if (!pack || !downloadUrl || !isValidExternalDownloadUrl(downloadUrl)) {
      return new Response(
        renderDialogueUnavailableHtml(
          "Dialogue Pack Unavailable",
          "This dialogue sound pack is either unpublished or its download URL is missing or invalid."
        ),
        {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    // Track pack downloads asynchronously without blocking redirect
    after(async () => {
      try {
        await countEvent({name:"record_dialogue_download",args:{pack_id:pack.id}});
      } catch {
        // Non-blocking optional telemetry
      }
    });

    // Redirect cleanly to the exact configured ZIP/external download URL
    return NextResponse.redirect(downloadUrl, {
      status: 307,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unexpected download error";
    return new Response(
      renderDialogueUnavailableHtml("Download Error", message),
      {
        status: 500,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
  }
}

export async function HEAD(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const packId = (id || "").trim();
    if (!UUID_REGEX.test(packId)) {
      return new NextResponse(null, { status: 400 });
    }

    const supabase = createPublicServerSupabase();
    if (!supabase) {
      return new NextResponse(null, { status: 503 });
    }

    const { data: pack, error } = await supabase
      .from("dialogue_packs")
      .select("download_url")
      .eq("id", packId)
      .eq("is_published", true)
      .eq("is_archived", false)
      .maybeSingle();

    const downloadUrl = (pack?.download_url || "").trim();
    if (error || !pack || !downloadUrl || !isValidExternalDownloadUrl(downloadUrl)) {
      return new NextResponse(null, { status: 404 });
    }

    return NextResponse.redirect(downloadUrl, {
      status: 307,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}
