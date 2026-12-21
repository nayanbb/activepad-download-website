import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { verifyAdminRequest } from "@/lib/supabase-admin-auth";
import { getExternalStorageConfig } from "@/lib/storage-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/\.zip$/i, "")
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "dialogue-pack"
  );
}

// GET /api/admin/dialogue-upload-url - Report external storage readiness to authenticated admin
export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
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

  const config = getExternalStorageConfig();
  return NextResponse.json({
    configured: config.configured,
    providerLabel: config.providerLabel,
    missingVars: config.missingVars,
  });
}

// POST /api/admin/dialogue-upload-url - Generate a presigned PUT URL for direct ZIP upload
export async function POST(request: Request) {
  try {
    const auth = await verifyAdminRequest(request);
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

    const config = getExternalStorageConfig();
    if (!config.configured || !config.endpoint || !config.accessKeyId || !config.secretAccessKey || !config.bucketName || !config.publicBaseUrl) {
      return NextResponse.json(
        {
          error: `External storage is not configured yet. Missing environment variables: ${config.missingVars.join(", ")}. Configure Cloudflare R2 or any S3-compatible bucket, or use Option B (External Download Link).`,
          missingVars: config.missingVars,
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const rawFileName = String(body?.fileName || "dialogue-pack.zip").trim();
    const fileSize = Number(body?.fileSize || 0);

    if (!rawFileName.toLowerCase().endsWith(".zip")) {
      return NextResponse.json(
        { error: "Only .zip archive uploads are permitted for dialogue packs." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      return NextResponse.json(
        { error: "Generated ZIP file cannot be empty." },
        { status: 400 }
      );
    }

    // Limit single upload to 4.5 GB (S3 single PUT limit is 5 GB)
    const maxSinglePutBytes = 4.5 * 1024 * 1024 * 1024;
    if (fileSize > maxSinglePutBytes) {
      return NextResponse.json(
        {
          error:
            "ZIP archive exceeds 4.5 GB single-PUT limit. Split into multiple dialogue pack volumes or use Option B with an external link.",
        },
        { status: 400 }
      );
    }

    const safeBase = sanitizeSlug(rawFileName);
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const objectKey = `dialogue-packs/${safeBase}-${uniqueSuffix}.zip`;

    const s3 = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
    });

    const command = new PutObjectCommand({
      Bucket: config.bucketName,
      Key: objectKey,
      ContentType: "application/zip",
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 900 });
    const publicUrl = `${config.publicBaseUrl}/${objectKey}`;

    return NextResponse.json({
      uploadUrl,
      publicUrl,
      objectKey,
      providerLabel: config.providerLabel,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to create upload URL";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
