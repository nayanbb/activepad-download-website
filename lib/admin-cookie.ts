export const ADMIN_SESSION_COOKIE = "ap_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface AdminSessionPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
  csrf: string;
}

export function readCleanEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned || undefined;
}

export function parseCookieHeader(
  cookieHeader: string | null,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return part.slice(eqIndex + 1).trim();
      }
    }
  }
  return null;
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodePayloadJson(encodedPayload: string): AdminSessionPayload | null {
  try {
    const bytes = base64UrlToUint8Array(encodedPayload);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<AdminSessionPayload>;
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
    return parsed as AdminSessionPayload;
  } catch {
    return null;
  }
}

/**
 * Verifies an HMAC-SHA256 signed admin session token using Web Crypto API
 * so Next.js Edge Middleware and server contexts share identical verification logic.
 */
export async function verifySessionTokenWebCrypto(
  token: string,
  secret: string
): Promise<AdminSessionPayload | null> {
  if (!token || !secret || secret.length < 16) return null;
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0) return null;

  const encodedPayload = token.slice(0, dotIndex);
  const encodedSignature = token.slice(dotIndex + 1);
  if (!encodedPayload || !encodedSignature || encodedSignature.includes(".")) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const sigBytes = base64UrlToUint8Array(encodedSignature);
    const sigBuffer = new Uint8Array(sigBytes).buffer;
    const dataBuffer = new Uint8Array(encoder.encode(encodedPayload)).buffer;
    const valid = await crypto.subtle.verify("HMAC", key, sigBuffer, dataBuffer);
    if (!valid) return null;

    const payload = decodePayloadJson(encodedPayload);
    if (!payload) return null;
    if (Date.now() >= payload.exp) return null;

    return payload;
  } catch {
    return null;
  }
}
