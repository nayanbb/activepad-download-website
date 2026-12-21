import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  readCleanEnv,
  verifySessionTokenWebCrypto,
} from "@/lib/admin-cookie";

const PUBLIC_ADMIN_AUTH_ROUTES = new Set([
  "/api/admin/login",
  "/api/admin/logout",
  "/api/admin/session",
]);

function applyAdminSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Expires", "0");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/admin") && !PUBLIC_ADMIN_AUTH_ROUTES.has(pathname)) {
    const secret = readCleanEnv("ADMIN_SESSION_SECRET") || "";
    const rawToken = request.cookies.get(ADMIN_SESSION_COOKIE)?.value || "";

    // If server auth secret is not configured yet, let the route handler return explicit 500 setup error.
    if (secret.length >= 16) {
      if (!rawToken) {
        return applyAdminSecurityHeaders(
          NextResponse.json(
            {
              error: "Unauthorized: admin session missing. Please sign in again.",
              expired: true,
            },
            { status: 401 }
          )
        );
      }

      const payload = await verifySessionTokenWebCrypto(rawToken, secret);
      if (!payload) {
        return applyAdminSecurityHeaders(
          NextResponse.json(
            {
              error:
                "Unauthorized: admin session is invalid or expired. Please sign in again.",
              expired: true,
            },
            { status: 401 }
          )
        );
      }
    }
  }

  return applyAdminSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
