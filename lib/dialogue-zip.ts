import JSZip from "jszip";

const IGNORED_SYSTEM_FILES = new Set([
  ".ds_store",
  "thumbs.db",
  "desktop.ini",
]);

export interface PackagedFolderZip {
  blob: Blob;
  suggestedFileName: string;
  fileCount: number;
  folderCount: number;
  samplePaths: string[];
  totalUncompressedBytes: number;
  zipByteSize: number;
}

/**
 * Normalizes a file's relative path while preserving nested folders and
 * guarding against path traversal segments.
 */
export function normalizeRelativePath(rawPath: string): string {
  const parts = rawPath
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.trim())
    .filter((p) => p && p !== "." && p !== "..");
  return parts.join("/");
}

/**
 * Packages an array/FileList of selected files (with webkitRelativePath when
 * selected as a folder) into a ZIP archive preserving the full internal folder structure.
 */
export async function packageFolderToZip(
  files: File[],
  packTitle: string,
  onProgress?: (percent: number, currentFile?: string) => void
): Promise<PackagedFolderZip> {
  const validFiles = files.filter((file) => {
    const base = file.name.toLowerCase();
    return !IGNORED_SYSTEM_FILES.has(base);
  });

  if (validFiles.length === 0) {
    throw new Error("The selected folder does not contain any valid files.");
  }

  const zip = new JSZip();
  const folderSet = new Set<string>();
  const samplePaths: string[] = [];
  let totalUncompressedBytes = 0;

  for (const file of validFiles) {
    const rawRel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      file.name;
    const relPath = normalizeRelativePath(rawRel) || file.name;

    const slashIdx = relPath.lastIndexOf("/");
    if (slashIdx > 0) {
      folderSet.add(relPath.slice(0, slashIdx));
    }

    if (samplePaths.length < 8) {
      samplePaths.push(relPath);
    }

    totalUncompressedBytes += file.size;
    zip.file(relPath, file);
  }

  const blob = await zip.generateAsync(
    {
      type: "blob",
      compression: "DEFLATE",
      compressionOptions: { level: 5 },
    },
    (metadata) => {
      if (onProgress) {
        onProgress(Math.round(metadata.percent), metadata.currentFile || undefined);
      }
    }
  );

  const safeSlug =
    (packTitle || "dialogue-pack")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "dialogue-pack";

  return {
    blob,
    suggestedFileName: `${safeSlug}.zip`,
    fileCount: validFiles.length,
    folderCount: folderSet.size,
    samplePaths,
    totalUncompressedBytes,
    zipByteSize: blob.size,
  };
}
