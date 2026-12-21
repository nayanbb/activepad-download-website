import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, parseCookieHeader } from "@/lib/admin-cookie";
import {
  clearAdminSessionCookie,
  verifyAdminSessionRequest,
  verifySameOriginRequest,
} from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const originCheck = verifySameOriginRequest(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  const rawCookie = parseCookieHeader(
    request.headers.get("cookie"),
    ADMIN_SESSION_COOKIE
  );

  // If a valid session cookie is present, enforce CSRF token to block CSRF logout attacks;
  // if no cookie or already expired, still allow idempotently clearing the cookie.
  if (rawCookie) {
    const sessionCheck = verifyAdminSessionRequest(request, { checkCsrf: true });
    if (!sessionCheck.ok && sessionCheck.status === 403) {
      return NextResponse.json(
        { error: sessionCheck.error },
        { status: 403 }
      );
    }
  }

  const response = NextResponse.json(
    { authenticated: false },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
  clearAdminSessionCookie(response);
  return response;
}
