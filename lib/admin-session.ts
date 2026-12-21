import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  type AdminSessionPayload,
  parseCookieHeader,
  readCleanEnv,
} from "@/lib/admin-cookie";

export interface AdminAuthConfig {
  username: string;
  password: string;
  secret: string;
}

export function getAdminAuthConfig():
  | { ok: true; config: AdminAuthConfig }
  | { ok: false; error: string; missingVars: string[] } {
  const username = readCleanEnv("ADMIN_USERNAME") || "";
  const password = readCleanEnv("ADMIN_PASSWORD") || "";
  const secret = readCleanEnv("ADMIN_SESSION_SECRET") || "";

  const missingVars: string[] = [];
  if (!username) missingVars.push("ADMIN_USERNAME");
  if (!password) missingVars.push("ADMIN_PASSWORD");
  if (!secret) {
    missingVars.push("ADMIN_SESSION_SECRET");
  } else if (secret.length < 16) {
    return {
      ok: false,
      error:
        "ADMIN_SESSION_SECRET is too short (minimum 16 characters required; 32+ random characters recommended).",
      missingVars: ["ADMIN_SESSION_SECRET"],
    };
  }

  if (missingVars.length > 0) {
    return {
      ok: false,
      error: `Server admin authentication is not configured. Missing environment variable(s): ${missingVars.join(
        ", "
      )}.`,
      missingVars,
    };
  }

  return {
    ok: true,
    config: { username, password, secret },
  };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Validates submitted username and password exclusively against server-side env vars
 * using constant-time SHA-256 digest comparison.
 */
export function verifyAdminCredentials(
  usernameInput: string,
  passwordInput: string
):
  | { ok: true; username: string }
  | { ok: false; error: string; status: number } {
  const cfg = getAdminAuthConfig();
  if (!cfg.ok) {
    return { ok: false, error: cfg.error, status: 500 };
  }

  const trimmedUser = usernameInput.trim();
  if (!trimmedUser || !passwordInput) {
    return {
      ok: false,
      error: "Admin username and password are required.",
      status: 400,
    };
  }

  const userMatches = timingSafeStringEqual(
    trimmedUser,
    cfg.config.username.trim()
  );
  const passwordMatches = timingSafeStringEqual(
    passwordInput,
    cfg.config.password
  );

  if (!userMatches || !passwordMatches) {
    return {
      ok: false,
      error: "Invalid admin username or password.",
      status: 401,
    };
  }

  return { ok: true, username: cfg.config.username.trim() };
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

/**
 * Mints a cryptographically random, HMAC-SHA256 signed session token containing
 * expiration metadata and a per-session CSRF secret.
 */
export function issueAdminSession(username: string): {
  token: string;
  csrfToken: string;
  expiresAt: number;
} {
  const cfg = getAdminAuthConfig();
  if (!cfg.ok) {
    throw new Error(cfg.error);
  }

  const nowMs = Date.now();
  const expiresAt = nowMs + ADMIN_SESSION_TTL_SECONDS * 1000;
  const payload: AdminSessionPayload = {
    sub: username,
    iat: nowMs,
    exp: expiresAt,
    jti: crypto.randomBytes(16).toString("hex"),
    csrf: crypto.randomBytes(24).toString("base64url"),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = signPayload(encodedPayload, cfg.config.secret);

  return {
    token: `${encodedPayload}.${signature}`,
    csrfToken: payload.csrf,
    expiresAt,
  };
}

export function verifySessionTokenNode(
  token: string,
  secret: string
): AdminSessionPayload | null {
  if (!token || !secret || secret.length < 16) return null;
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0) return null;

  const encodedPayload = token.slice(0, dotIndex);
  const encodedSignature = token.slice(dotIndex + 1);
  if (!encodedPayload || !encodedSignature || encodedSignature.includes(".")) {
    return null;
  }

  const expectedSig = signPayload(encodedPayload, secret);
  if (!timingSafeStringEqual(encodedSignature, expectedSig)) {
    return null;
  }

  try {
    const rawJson = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed = JSON.parse(rawJson) as Partial<AdminSessionPayload>;
    if (
      typeof parsed?.sub !== "string" ||
      !parsed.sub ||
      typeof parsed?.iat !== "number" ||
      typeof parsed?.exp !== "number" ||
      !Number.isFinite(parsed.iat) ||
      !Number.isFinite(parsed.exp) ||
      typeof parsed?.jti !== "string" ||
      !parsed.jti ||
      typeof parsed?.csrf !== "string" ||
      !parsed.csrf
    ) {
      return null;
    }
    if (Date.now() >= parsed.exp) {
      return null;
    }
    return parsed as AdminSessionPayload;
  } catch {
    return null;
  }
}

export function verifySameOriginRequest(request: Request): {
  ok: true;
} | {
  ok: false;
  error: string;
} {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  const hostHeader =
    request.headers.get("x-forwarded-host") || request.headers.get("host");

  if (!hostHeader) return { ok: true };

  const expectedHost = hostHeader.split(",")[0].trim().toLowerCase();

  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (originHost !== expectedHost) {
        return {
          ok: false,
          error: "Cross-origin request rejected by security policy.",
        };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Invalid request Origin header." };
    }
  }

  if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      if (refererHost !== expectedHost) {
        return {
          ok: false,
          error: "Cross-origin referer rejected by security policy.",
        };
      }
    } catch {
      return { ok: false, error: "Invalid request Referer header." };
    }
  }

  return { ok: true };
}

export type SessionVerificationResult =
  | { ok: true; session: AdminSessionPayload }
  | { ok: false; error: string; status: number; expired?: boolean };

/**
 * Validates HTTP-only session cookie signature, expiration, configured username match,
 * same-origin headers, and X-CSRF-Token on state-changing requests.
 */
export function verifyAdminSessionRequest(
  request: Request,
  options: { checkCsrf?: boolean } = {}
): SessionVerificationResult {
  const cfg = getAdminAuthConfig();
  if (!cfg.ok) {
    return { ok: false, error: cfg.error, status: 500 };
  }

  const rawToken = parseCookieHeader(
    request.headers.get("cookie"),
    ADMIN_SESSION_COOKIE
  );
  if (!rawToken) {
    return {
      ok: false,
      error: "Unauthorized: admin session cookie missing. Please sign in.",
      status: 401,
    };
  }

  const session = verifySessionTokenNode(rawToken, cfg.config.secret);
  if (!session) {
    return {
      ok: false,
      error: "Unauthorized: admin session is invalid or has expired. Please sign in again.",
      status: 401,
      expired: true,
    };
  }

  if (!timingSafeStringEqual(session.sub, cfg.config.username.trim())) {
    return {
      ok: false,
      error: "Unauthorized: admin credentials changed. Please sign in again.",
      status: 401,
      expired: true,
    };
  }

  const method = (request.method || "GET").toUpperCase();
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method);
  const shouldCheckCsrf = options.checkCsrf ?? isMutation;

  if (isMutation) {
    const originCheck = verifySameOriginRequest(request);
    if (!originCheck.ok) {
      return { ok: false, error: originCheck.error, status: 403 };
    }
  }

  if (shouldCheckCsrf) {
    const csrfHeader = (request.headers.get("x-csrf-token") || "").trim();
    if (!csrfHeader || !timingSafeStringEqual(csrfHeader, session.csrf)) {
      return {
        ok: false,
        error: "Forbidden: invalid or missing CSRF token. Refresh the admin panel and retry.",
        status: 403,
      };
    }
  }

  return { ok: true, session };
}

export function setAdminSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export function clearAdminSessionCookie(res: NextResponse): void {
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
