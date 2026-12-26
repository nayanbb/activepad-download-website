import { independentRelease } from "@/lib/continuity/release.mjs";
import { NextResponse } from "next/server";
import { getPublicAppUpdateSettings } from "@/lib/app-update-config";
import { isValidExternalDownloadUrl } from "@/lib/url-validator";

export const dynamic = "force-dynamic";

function renderUnavailableHtml(reason?: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Activepad Max APK Update - Unavailable</title>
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
      background: rgba(56, 189, 248, 0.15);
      border: 1px solid rgba(56, 189, 248, 0.3);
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
      background: linear-gradient(110deg,#0284c7,#38bdf8);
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
    <div class="icon">🔄</div>
    <h1>Update Link Currently Unavailable</h1>
    <p>${
      reason ||
      "No update download link is currently enabled by the administrator. Please check back shortly or visit our homepage."
    }</p>
    <div class="actions">
      <a href="/">← Return to Homepage</a>
      <a href="/support" class="secondary">Contact Support</a>
    </div>
  </div>
</body>
</html>`;
}

// GET /api/update-download - Redirects users to the configured Update APK download URL
export async function GET() {
  const emergency = await independentRelease();
  if(emergency)return NextResponse.redirect(emergency.downloadUrl,{status:302,headers:{"Cache-Control":"no-store"}});
  const settings = await getPublicAppUpdateSettings();
  const isEnabled = Boolean(settings.update_enabled ?? settings.is_enabled);
  const targetUrl = (settings.update_download_url || settings.update_url || "").trim();

  if (!isEnabled || !targetUrl || !isValidExternalDownloadUrl(targetUrl)) {
    return new Response(
      renderUnavailableHtml(
        "The APK update link is currently disabled or being updated. Please visit our homepage to download the latest available release."
      ),
      {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
  }

  // 302 redirect to the configured HTTPS download URL (MediaFire, Google Drive, Dropbox, etc.)
  return NextResponse.redirect(targetUrl, { status: 302 });
}
