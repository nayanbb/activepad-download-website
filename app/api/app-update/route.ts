import { NextResponse } from "next/server";
import { getPublicAppUpdateSettings } from "@/lib/app-update-config";

export const dynamic = "force-dynamic";

// GET /api/app-update - Public read of update button status
export async function GET() {
  const settings = await getPublicAppUpdateSettings();
  return NextResponse.json({ settings });
}
