import { NextResponse } from "next/server";
import {
  clearAdminSessionCookie,
  getAdminAuthConfig,
  verifyAdminSessionRequest,
} from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cfg = getAdminAuthConfig();
  if (!cfg.ok) {
    return NextResponse.json(
      {
        authenticated: false,
        configReady: false,
        configError: cfg.error,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const check = verifyAdminSessionRequest(request, { checkCsrf: false });
  if (!check.ok) {
    const response = NextResponse.json(
      {
        authenticated: false,
        configReady: true,
        expired: Boolean(check.expired),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
    if (check.expired) {
      clearAdminSessionCookie(response);
    }
    return response;
  }

  return NextResponse.json(
    {
      authenticated: true,
      configReady: true,
      username: check.session.sub,
      csrfToken: check.session.csrf,
      expiresAt: check.session.exp,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
