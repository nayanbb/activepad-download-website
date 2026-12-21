export type DialogueDownloadType = "uploaded_zip" | "external_link";

export interface DialoguePack {
  id: string;
  title: string;
  short_description: string;
  detailed_description?: string | null;
  version: string;
  release_date: string;
  download_type: DialogueDownloadType;
  download_url: string;
  file_size?: number | null;
  cover_image_url?: string | null;
  is_published: boolean;
  is_archived: boolean;
  download_count?: number;
  created_at: string;
  updated_at?: string | null;
}

/**
 * Formats a byte count into a human-readable string (e.g. "24.6 MB").
 */
export function formatBytes(bytes?: number | null): string | null {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }

  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value >= 100 || unitIndex === 0 ? Math.round(value) : value.toFixed(1)} ${units[unitIndex]}`;
}

/**
 * Formats an ISO/DATE string deterministically in UTC so Server Components
 * and Client Components render identical text without hydration mismatches.
 */
export function formatUtcDate(dateInput?: string | null): string {
  if (!dateInput) return "N/A";
  const normalized =
    /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? `${dateInput}T00:00:00Z` : dateInput;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return dateInput;

  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Renders the styled unavailable/error HTML response for dialogue downloads.
 */
export function renderDialogueUnavailableHtml(
  title: string,
  reason: string
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} — Activepad</title>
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
    h1 { font-size: 22px; margin: 0 0 12px; font-weight: 800; }
    p { color: #b6acbd; font-size: 14px; line-height: 1.6; margin: 0 0 28px; }
    .actions { display: flex; flex-direction: column; gap: 10px; }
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
    <div class="icon">🎧</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(reason)}</p>
    <div class="actions">
      <a href="/#dialogues">← Return to Dialogue Sounds</a>
      <a href="/support" class="secondary">Contact Support</a>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
