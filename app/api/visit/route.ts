import {countEvent} from "@/lib/website-analytics";
import crypto from "node:crypto";
import { NextResponse } from "next/server";


export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CRAWLER_UA_PATTERN =
  /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|ahrefsbot|semrushbot|facebookexternalhit|twitterbot|rogerbot|linkedinbot|embedly|quora link preview|showyoubot|outbrain|pinterest/i;

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * Records a privacy-friendly anonymous website visit.
 * - Stores no IP addresses, user agents, or personally identifiable information.
 * - Uses daily SHA-256 hashed anonymous tokens to estimate unique daily visitors.
 * - Uses session cookies + client sessionStorage to avoid recounting page refreshes.
 */
export async function POST(request: Request) {
  try {
    const userAgent = request.headers.get("user-agent") || "";
    if (CRAWLER_UA_PATTERN.test(userAgent)) {
      return NextResponse.json({ recorded: false, reason: "crawler" });
    }

    let rawVisitorId = "";
    try {
      const body = await request.json();
      const candidate =
        typeof body?.visitorId === "string" ? body.visitorId.trim() : "";
      if (/^[a-zA-Z0-9_-]{12,80}$/.test(candidate)) {
        rawVisitorId = candidate;
      }
    } catch {
      // Allow empty/malformed JSON gracefully by generating a random session token
    }

    const todayUtc = new Date().toISOString().slice(0, 10);
    const cookieHeader = request.headers.get("cookie");
    const existingDateCookie = readCookie(cookieHeader, "ap_vd");
    const existingSessionCookie = readCookie(cookieHeader, "ap_sid");

    const sessionId =
      existingSessionCookie || crypto.randomUUID().replace(/-/g, "");
    const stableAnonymousId = rawVisitorId || sessionId;

    // Count a session visit at most once per active session / day cookie
    const shouldCountSessionVisit =
      !existingSessionCookie || existingDateCookie !== todayUtc;

    // Hash with today's UTC date so raw token never persists across days
    const tokenHash = crypto
      .createHash("sha256")
      .update(`${todayUtc}:${stableAnonymousId}`)
      .digest("hex");

    await countEvent({name:"record_website_visit",args:{p_token_hash:tokenHash,p_count_visit:shouldCountSessionVisit}});
    const response = NextResponse.json({
      recorded: true,
      sessionCounted: shouldCountSessionVisit,
    });

    const isProd = process.env.NODE_ENV === "production";
    if (!existingSessionCookie) {
      response.cookies.set("ap_sid", sessionId, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
      });
    }

    response.cookies.set("ap_vd", todayUtc, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch {
    return NextResponse.json({ recorded: false, reason: "unexpected_error" });
  }
}
