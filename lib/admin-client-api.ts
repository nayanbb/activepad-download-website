export const ADMIN_UNAUTHORIZED_EVENT = "ap-admin-unauthorized";

let inMemoryCsrfToken = "";

export function setAdminCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = typeof token === "string" ? token.trim() : "";
}

export function clearAdminCsrfToken(): void {
  inMemoryCsrfToken = "";
}

export function notifyAdminUnauthorized(message?: string): void {
  clearAdminCsrfToken();
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(ADMIN_UNAUTHORIZED_EVENT, {
        detail:
          message ||
          "Admin session expired or unauthorized. Please sign in again.",
      })
    );
  }
}

export function extractDetailedError(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (err instanceof Error) {
    const parts: string[] = [err.message || fallback];
    let cursor: unknown = err.cause;
    let depth = 0;
    while (cursor && depth < 3) {
      parts.push(
        `Cause: ${cursor instanceof Error ? cursor.message : String(cursor)}`
      );
      cursor = cursor instanceof Error ? cursor.cause : undefined;
      depth += 1;
    }
    return parts.join(" — ");
  }
  return String(err) || fallback;
}

export interface ParsedApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string;
  expired: boolean;
}

export async function safeParseApiResponse<T = Record<string, unknown>>(
  res: Response,
  fallbackError: string
): Promise<ParsedApiResult<T>> {
  const rawText = await res.text();
  let parsed:
    | (T & {
        error?: unknown;
        cause?: unknown;
        expired?: unknown;
      })
    | null = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as T & {
        error?: unknown;
        cause?: unknown;
        expired?: unknown;
      };
    } catch {
      parsed = null;
    }
  }

  const rawError =
    parsed && typeof parsed.error === "string" && parsed.error.trim()
      ? parsed.error.trim()
      : !res.ok
      ? rawText.trim().slice(0, 240) || `${fallbackError} (HTTP ${res.status})`
      : "";

  const cause =
    parsed && typeof parsed.cause === "string" ? parsed.cause.trim() : undefined;

  const fullMessage =
    cause && !rawError.includes(cause) ? `${rawError} (Cause: ${cause})` : rawError;

  const expired = Boolean(parsed?.expired) || res.status === 401;

  if (res.status === 401) {
    notifyAdminUnauthorized(fullMessage || fallbackError);
  }

  return {
    ok: res.ok,
    status: res.status,
    data: parsed,
    errorMessage: fullMessage,
    expired,
  };
}

export async function ensureAdminCsrfToken(): Promise<string> {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;

  const res = await fetch("/api/admin/session", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  const payload = (await res.json()) as {
    authenticated?: boolean;
    csrfToken?: string;
    expired?: boolean;
  };

  if (payload?.authenticated && typeof payload.csrfToken === "string") {
    inMemoryCsrfToken = payload.csrfToken.trim();
    return inMemoryCsrfToken;
  }

  notifyAdminUnauthorized(
    payload?.expired
      ? "Admin session expired. Please sign in again."
      : "Admin sign-in required."
  );
  throw new Error("Admin session expired. Please sign in again.");
}

/**
 * Sends authenticated cookie-backed admin requests, automatically attaching
 * the session-bound X-CSRF-Token header on state-changing HTTP methods.
 */
export async function adminFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers);

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = await ensureAdminCsrfToken();
    headers.set("X-CSRF-Token", csrf);
  }

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  // If CSRF token rotated in another tab/login, refresh once cleanly on 403 CSRF mismatch
  if (res.status === 403 && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    const clonedText = await res.clone().text();
    if (/CSRF/i.test(clonedText)) {
      inMemoryCsrfToken = "";
      const freshCsrf = await ensureAdminCsrfToken();
      headers.set("X-CSRF-Token", freshCsrf);
      return fetch(input, {
        ...init,
        headers,
        credentials: "include",
        cache: "no-store",
      });
    }
  }

  return res;
}
