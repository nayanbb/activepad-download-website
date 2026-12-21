/**
 * External S3-compatible object storage configuration for Dialogue Pack ZIP files.
 * Works with Cloudflare R2 (10 GB free storage, zero egress fees), Backblaze B2,
 * AWS S3, DigitalOcean Spaces, or any S3-compatible provider without routing large
 * archives through Vercel serverless payloads.
 */

export interface ExternalStorageConfig {
  configured: boolean;
  providerLabel: string;
  endpoint?: string;
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucketName?: string;
  publicBaseUrl?: string;
  missingVars: string[];
}

export function getExternalStorageConfig(): ExternalStorageConfig {
  const r2AccountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const explicitEndpoint = process.env.S3_ENDPOINT?.trim() || "";
  const endpoint =
    explicitEndpoint ||
    (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : "");

  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.S3_BUCKET_NAME?.trim() || "";
  const publicBaseUrl = (process.env.S3_PUBLIC_BASE_URL?.trim() || "").replace(
    /\/+$/,
    ""
  );
  const region =
    process.env.S3_REGION?.trim() || (r2AccountId ? "auto" : "us-east-1");

  const missingVars: string[] = [];
  if (!endpoint) {
    missingVars.push("R2_ACCOUNT_ID (or S3_ENDPOINT)");
  }
  if (!accessKeyId) missingVars.push("S3_ACCESS_KEY_ID");
  if (!secretAccessKey) missingVars.push("S3_SECRET_ACCESS_KEY");
  if (!bucketName) missingVars.push("S3_BUCKET_NAME");
  if (!publicBaseUrl) missingVars.push("S3_PUBLIC_BASE_URL");

  const providerLabel = r2AccountId
    ? "Cloudflare R2 (S3-Compatible)"
    : explicitEndpoint
    ? "S3-Compatible Object Storage"
    : "External Object Storage (Not Configured)";

  return {
    configured: missingVars.length === 0,
    providerLabel,
    endpoint: endpoint || undefined,
    region,
    accessKeyId: accessKeyId || undefined,
    secretAccessKey: secretAccessKey || undefined,
    bucketName: bucketName || undefined,
    publicBaseUrl: publicBaseUrl || undefined,
    missingVars,
  };
}
