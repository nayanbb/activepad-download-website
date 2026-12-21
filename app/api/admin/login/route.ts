import { NextResponse } from "next/server";
import {
  issueAdminSession,
  setAdminSessionCookie,
  verifyAdminCredentials,
  verifySameOriginRequest,
} from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginRequest(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.error }, { status: 403 });
    }

    let body: { username?: unknown; password?: unknown };
    try {
      body = (await request.json()) as { username?: unknown; password?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const username = typeof body?.username === "string" ? body.username : "";
    const password = typeof body?.password === "string" ? body.password : "";

    const credentialCheck = verifyAdminCredentials(username, password);
    if (!credentialCheck.ok) {
      return NextResponse.json(
        { error: credentialCheck.error },
        { status: credentialCheck.status }
      );
    }

    const session = issueAdminSession(credentialCheck.username);
    const response = NextResponse.json(
      {
        authenticated: true,
        username: credentialCheck.username,
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );

    setAdminSessionCookie(response, session.token);
    return response;
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to sign in.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
