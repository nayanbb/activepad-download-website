import { NextResponse } from "next/server";
import {
  classifyDbFailure,
  extractErrorDiagnostics,
  formatErrorDetails,
  verifyAdminRequest,
  type TransportErrorTracker,
} from "@/lib/supabase-admin-auth";
import {
  buildVisitorStatsResponse,
  type DailyVisitRow,
} from "@/lib/visitor-stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/admin/visitor-stats - Fetch aggregate visitor analytics (admin only)
export async function GET(request: Request) {
  try {
    const tracker: TransportErrorTracker = {};
    const auth = await verifyAdminRequest(request, tracker);
    if ("error" in auth) {
      return NextResponse.json(
        {
          error: auth.error,
          ...(auth.expired ? { expired: true } : {}),
          ...(auth.transportError ? { transportError: true } : {}),
          ...(auth.cause ? { cause: auth.cause } : {}),
        },
        { status: auth.status }
      );
    }

    const { data, error } = await auth.supabase
      .from("website_visit_stats")
      .select("visit_date, total_visits, unique_visitors")
      .order("visit_date", { ascending: false });

    if (error) {
      const failure = classifyDbFailure(error, tracker, "website_visit_stats");
      return NextResponse.json(
        {
          error: failure.message,
          ...(failure.transportError ? { transportError: true } : {}),
          ...(failure.cause ? { cause: failure.cause } : {}),
        },
        { status: failure.status }
      );
    }

    return NextResponse.json(
      buildVisitorStatsResponse((data || []) as DailyVisitRow[])
    );
  } catch (err: unknown) {
    const { cause } = extractErrorDiagnostics(err);
    const full = formatErrorDetails(err) || "Failed to load visitor statistics";
    const isTransport = /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|network/i.test(full);
    return NextResponse.json(
      {
        error: full,
        ...(isTransport ? { transportError: true } : {}),
        ...(cause ? { cause } : {}),
      },
      { status: isTransport ? 503 : 500 }
    );
  }
}
