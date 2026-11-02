import { NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !key) {
      return new NextResponse(
        "Download service unavailable: Supabase configuration missing",
        {
          status: 500,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }
      );
    }

    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1. Retrieve the latest active APK release
    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("file_path, version")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (releaseError) {
      console.error("Database query error:", releaseError.message);
      return new NextResponse(`Database error: ${releaseError.message}`, {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    if (!release?.file_path) {
      return new NextResponse("No active APK release found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    // 2. Resolve the public URL from the apk-releases storage bucket
    const { data: storageData } = supabase.storage
      .from("apk-releases")
      .getPublicUrl(release.file_path);

    if (!storageData?.publicUrl) {
      return new NextResponse("Failed to resolve APK storage URL", {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    // 3. Fetch the actual APK file from Supabase storage (preserving Range header if present)
    const range = request.headers.get("range");
    const fetchHeaders: HeadersInit = {};
    if (range) {
      fetchHeaders["Range"] = range;
    }

    const apkResponse = await fetch(storageData.publicUrl, {
      headers: fetchHeaders,
      cache: "no-store",
    });

    if (!apkResponse.ok || !apkResponse.body) {
      console.error("Storage fetch failed:", apkResponse.status, apkResponse.statusText);
      const isNotFound = apkResponse.status === 404;
      return new NextResponse(
        isNotFound ? "APK file not found in storage" : "Failed to fetch APK from storage",
        {
          status: isNotFound ? 404 : 502,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }
      );
    }

    // 4. Increment download count only for successful full-file responses (HTTP 200)
    if (apkResponse.status === 200) {
      after(async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const { error: countError } = await supabase.rpc("record_apk_download");
            if (!countError) {
              break;
            }
            console.warn(`Download counter attempt ${attempt} warning:`, countError.message);
          } catch (rpcErr) {
            console.warn(`Download counter attempt ${attempt} exception:`, rpcErr);
          }
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
      });
    }

    // 5. Prepare download response headers
    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", 'attachment; filename="Activepad.apk"');
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    headers.set("Accept-Ranges", "bytes");

    const contentLength = apkResponse.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    if (apkResponse.status === 206) {
      const contentRange = apkResponse.headers.get("content-range");
      if (contentRange) {
        headers.set("Content-Range", contentRange);
      }
    }

    // 6. Stream the APK to the visitor
    return new Response(apkResponse.body, {
      status: apkResponse.status,
      headers,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("Unhandled download API error:", err);
    return new NextResponse(`Download error: ${message}`, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

export async function HEAD(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !key) {
      return new NextResponse(null, { status: 500 });
    }

    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("file_path")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (releaseError) return new NextResponse(null, { status: 500 });
    if (!release?.file_path) return new NextResponse(null, { status: 404 });

    const { data: storageData } = supabase.storage
      .from("apk-releases")
      .getPublicUrl(release.file_path);

    if (!storageData?.publicUrl) return new NextResponse(null, { status: 500 });

    const storageRes = await fetch(storageData.publicUrl, {
      method: "HEAD",
      cache: "no-store",
    });

    if (!storageRes.ok) {
      return new NextResponse(null, {
        status: storageRes.status === 404 ? 404 : 502,
      });
    }

    const headers = new Headers();
    headers.set("Content-Type", "application/vnd.android.package-archive");
    headers.set("Content-Disposition", 'attachment; filename="Activepad.apk"');
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    headers.set("Accept-Ranges", "bytes");

    const contentLength = storageRes.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    return new NextResponse(null, { status: 200, headers });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}
