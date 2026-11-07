import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    // Revalidate the homepage and layout to immediately show newly published releases
    revalidatePath("/", "layout");
    revalidatePath("/");

    return NextResponse.json({
      revalidated: true,
      timestamp: Date.now(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Revalidation failed";
    console.error("Revalidation error:", message);
    return NextResponse.json(
      { revalidated: false, error: message },
      { status: 500 }
    );
  }
}

