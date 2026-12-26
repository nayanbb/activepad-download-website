import { independentRelease } from "@/lib/continuity/release.mjs";
import { NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isValidExternalDownloadUrl } from "@/lib/url-validator";

export const dynamic = "force-dynamic";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function renderUnavailableHtml(reason?: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Activepad APK Download - Unavailable</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0c0814;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 24px;
    }
    .card {
      background: #181126;
      border: 1px solid #2e1f47;
      border-radius: 20px;
      padding: 40px 32px;
      max-width: 480px;
      text-align: center;
      box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    }
    .icon {
      width: 60px;
      height: 60px;
      margin: 0 auto 20px;
      border-radius: 50%;
      background: rgba(189, 22, 255, 0.15);
      border: 1px solid rgba(189, 22, 255, 0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
    }
    h1 {
      font-size: 22px;
      margin: 0 0 12px;
      font-weight: 800;
      letter-spacing: -0.5px;
    }
    p {
      color: #b6acbd;
      font-size: 14px;
      line-height: 1.6;
      margin: 0 0 28px;
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(110deg,#a900ed,#df35ff);
      color: #fff;
      text-decoration: none;
      padding: 13px 24px;
      border-radius: 10px;
      font-weight: 700;
      font-size: 13px;
      transition: transform 0.2s ease, opacity 0.2s ease;
    }
    a:hover {
      opacity: 0.95;
      transform: translateY(-1px);
    }
    a.secondary {
      background: transparent;
      border: 1px solid #392747;
      color: #d8cde3;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">📦</div>
    <h1>Download Currently Unavailable</h1>
    <p>${
      reason ||
      "No active APK download link is currently available. Our team is publishing an update. Please check back shortly or visit our support page."
    }</p>
    <div class="actions">
      <a href="/">← Return to Homepage</a>
      <a href="/support" class="secondary">Contact Support</a>
    </div>
  </div>
</body>
</html>`;
}

export async function GET(request: Request) {
  try {
    const emergency = await independentRelease();
    if (emergency) {
      const headers = {"Cache-Control":"no-store"};
      if(new URL(request.url).searchParams.get("format")==="json")return NextResponse.json({version:emergency.releaseVersion,version_name:emergency.releaseName,download_url:emergency.downloadUrl},{headers});
      return NextResponse.redirect(emergency.downloadUrl,{status:307,headers});
    }
    const supabase = getSupabase();
    if (!supabase) {
      return new Response(
        renderUnavailableHtml("Download service is currently unavailable. Supabase configuration is missing."),
        {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    // 1. Retrieve the latest active APK release
    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (releaseError) {
      console.error("Database query error:", releaseError.message);
      return new Response(
        renderUnavailableHtml(`Database error: ${releaseError.message}`),
        {
          status: 500,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    // Resolve external download URL from download_url or file_path
    const downloadUrl = (release?.download_url || release?.file_path || "").trim();

    if (!release || !downloadUrl || !isValidExternalDownloadUrl(downloadUrl)) {
      return new Response(
        renderUnavailableHtml("No active APK download link is currently configured. Please check back shortly or visit our support page."),
        {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    // 2. Count download click asynchronously before user redirect
    after(async () => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const { error: countError } = await supabase.rpc("record_apk_download");
          if (!countError) break;
          console.warn(`Download counter attempt ${attempt} warning:`, countError.message);
        } catch (rpcErr) {
          console.warn(`Download counter attempt ${attempt} exception:`, rpcErr);
        }
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    });

    // 3. Support JSON query if requested via ?format=json
    const { searchParams } = new URL(request.url);
    if (searchParams.get("format") === "json") {
      return NextResponse.json({
        version: release.version,
        version_name: release.version_name || null,
        download_url: downloadUrl,
      });
    }

    // 4. Redirect directly to the exact active external download URL
    return NextResponse.redirect(downloadUrl, {
      status: 307,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("Unhandled download API error:", err);
    return new Response(renderUnavailableHtml(`Download error: ${message}`), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
}

export async function HEAD(request: Request) {
  try {
    const emergency = await independentRelease();
    if(emergency)return NextResponse.redirect(emergency.downloadUrl,{status:307,headers:{"Cache-Control":"no-store"}});
    const supabase = getSupabase();
    if (!supabase) {
      return new NextResponse(null, { status: 503 });
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (releaseError || !release) {
      return new NextResponse(null, { status: 404 });
    }

    const downloadUrl = (release.download_url || release.file_path || "").trim();
    if (!downloadUrl || !isValidExternalDownloadUrl(downloadUrl)) {
      return new NextResponse(null, { status: 404 });
    }

    // Return redirect headers without body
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
