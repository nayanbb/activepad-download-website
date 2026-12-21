"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  adminFetch,
  extractDetailedError,
  safeParseApiResponse,
} from "@/lib/admin-client-api";
import {
  type DialogueDownloadType,
  type DialoguePack,
  formatBytes,
  formatUtcDate,
} from "@/lib/dialogue-packs";
import { packageFolderToZip, type PackagedFolderZip } from "@/lib/dialogue-zip";
import {
  isValidExternalDownloadUrl,
  validateExternalDownloadUrl,
} from "@/lib/url-validator";

type StorageStatus = {
  checked: boolean;
  configured: boolean;
  providerLabel: string;
  missingVars: string[];
};

type FilterTab = "active" | "published" | "drafts" | "archived" | "all";

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function DialogueManagementPanel() {
  const [packs, setPacks] = useState<DialoguePack[]>([]);
  const [loadingPacks, setLoadingPacks] = useState(false);
  const [listError, setListError] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("active");

  // External storage readiness status (Cloudflare R2 / S3)
  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    checked: false,
    configured: false,
    providerLabel: "Checking external storage…",
    missingVars: [],
  });

  // --- SECTION A: DIALOGUE PACK MANAGEMENT FORM STATE ---
  const [editingPackId, setEditingPackId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("1.0");
  const [releaseDate, setReleaseDate] = useState(getTodayDateString);
  const [shortDescription, setShortDescription] = useState("");
  const [detailedDescription, setDetailedDescription] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [downloadType, setDownloadType] =
    useState<DialogueDownloadType>("external_link");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);
  const [manualSizeMb, setManualSizeMb] = useState("");

  // Option A: Folder -> ZIP & Direct Upload state
  const folderInputRef = useRef<HTMLInputElement>(null);
  const prebuiltZipInputRef = useRef<HTMLInputElement>(null);
  const activeUploadXhrRef = useRef<XMLHttpRequest | null>(null);

  const [packagedZip, setPackagedZip] = useState<PackagedFolderZip | null>(null);
  const [localZipBlobUrl, setLocalZipBlobUrl] = useState<string | null>(null);
  const [zipStage, setZipStage] = useState<
    "idle" | "zipping" | "ready" | "uploading" | "uploaded" | "error"
  >("idle");
  const [zipProgress, setZipProgress] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [zipInfoMessage, setZipInfoMessage] = useState("");
  const [zipError, setZipError] = useState("");

  const [packSaving, setPackSaving] = useState(false);
  const [packStatusMsg, setPackStatusMsg] = useState("");
  const [packErrorMsg, setPackErrorMsg] = useState("");

  // --- SECTION B: DIALOGUE DESCRIPTION MANAGEMENT STATE ---
  const [descPackId, setDescPackId] = useState("");
  const [descTitle, setDescTitle] = useState("");
  const [descVersion, setDescVersion] = useState("");
  const [descReleaseDate, setDescReleaseDate] = useState("");
  const [descShort, setDescShort] = useState("");
  const [descDetailed, setDescDetailed] = useState("");
  const [descCoverUrl, setDescCoverUrl] = useState("");
  const [descPublished, setDescPublished] = useState(true);
  const [descSaving, setDescSaving] = useState(false);
  const [descStatusMsg, setDescStatusMsg] = useState("");
  const [descErrorMsg, setDescErrorMsg] = useState("");

  const mergePackIntoState = useCallback((saved: DialoguePack) => {
    setPacks((prev) => {
      const next = prev.filter((item) => item.id !== saved.id);
      return [saved, ...next].sort((a, b) => {
        const dCmp = (b.release_date || "").localeCompare(a.release_date || "");
        if (dCmp !== 0) return dCmp;
        return (b.created_at || "").localeCompare(a.created_at || "");
      });
    });
  }, []);

  const callDialogueEndpoint = useCallback(
    async <T extends { message?: string; pack?: DialoguePack }>(
      method: "POST" | "PATCH",
      apiBody: Record<string, unknown>,
      fallbackLabel: string
    ): Promise<{ pack?: DialoguePack; message?: string }> => {
      const res = await adminFetch("/api/admin/dialogues", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apiBody),
      });

      const parsed = await safeParseApiResponse<T>(res, fallbackLabel);
      if (!parsed.ok || !parsed.data) {
        throw new Error(parsed.errorMessage || fallbackLabel);
      }

      return {
        pack: parsed.data.pack,
        message: parsed.data.message,
      };
    },
    []
  );

  const loadStorageStatus = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/dialogue-upload-url");
      if (res.ok) {
        const data = await res.json();
        setStorageStatus({
          checked: true,
          configured: Boolean(data.configured),
          providerLabel: String(data.providerLabel || "External Storage"),
          missingVars: Array.isArray(data.missingVars) ? data.missingVars : [],
        });
      }
    } catch {
      // Leave checked false cleanly
    }
  }, []);

  const fetchPacks = useCallback(async () => {
    setLoadingPacks(true);
    setListError("");
    try {
      const res = await adminFetch("/api/admin/dialogues");
      const parsed = await safeParseApiResponse<{ packs?: DialoguePack[] }>(
        res,
        "Failed to load dialogue packs."
      );
      if (!parsed.ok || !parsed.data) {
        setListError(parsed.errorMessage || "Failed to load dialogue packs.");
        return;
      }
      setPacks((parsed.data.packs || []) as DialoguePack[]);
    } catch (err: unknown) {
      setListError(
        extractDetailedError(err, "Network error loading dialogue packs.")
      );
    } finally {
      setLoadingPacks(false);
    }
  }, []);

  useEffect(() => {
    void fetchPacks();
    void loadStorageStatus();
  }, [fetchPacks, loadStorageStatus]);

  // Set webkitdirectory attributes cleanly without TS JSX property errors
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute("webkitdirectory", "");
      el.setAttribute("directory", "");
    }
  }, [downloadType]);

  // Clean up object URLs on unmount or replacement
  useEffect(() => {
    return () => {
      if (localZipBlobUrl) {
        URL.revokeObjectURL(localZipBlobUrl);
      }
    };
  }, [localZipBlobUrl]);

  const populateDescriptionForm = useCallback((pack: DialoguePack) => {
    setDescPackId(pack.id);
    setDescTitle(pack.title);
    setDescVersion(pack.version);
    setDescReleaseDate(pack.release_date || getTodayDateString());
    setDescShort(pack.short_description);
    setDescDetailed(pack.detailed_description || "");
    setDescCoverUrl(pack.cover_image_url || "");
    setDescPublished(pack.is_published);
    setDescStatusMsg("");
    setDescErrorMsg("");
  }, []);

  // Automatically select first pack for Description Management if none selected yet
  useEffect(() => {
    if (!descPackId && packs.length > 0) {
      populateDescriptionForm(packs[0]);
    }
  }, [descPackId, packs, populateDescriptionForm]);

  function clearZipSelection() {
    if (activeUploadXhrRef.current) {
      activeUploadXhrRef.current.abort();
      activeUploadXhrRef.current = null;
    }
    if (localZipBlobUrl) {
      URL.revokeObjectURL(localZipBlobUrl);
      setLocalZipBlobUrl(null);
    }
    setPackagedZip(null);
    setZipStage("idle");
    setZipProgress(0);
    setUploadProgress(0);
    setZipInfoMessage("");
    setZipError("");
    if (folderInputRef.current) folderInputRef.current.value = "";
    if (prebuiltZipInputRef.current) prebuiltZipInputRef.current.value = "";
  }

  function resetPackForm() {
    setEditingPackId(null);
    setTitle("");
    setVersion("1.0");
    setReleaseDate(getTodayDateString());
    setShortDescription("");
    setDetailedDescription("");
    setCoverImageUrl("");
    setIsPublished(true);
    setDownloadType("external_link");
    setDownloadUrl("");
    setFileSizeBytes(null);
    setManualSizeMb("");
    setPackStatusMsg("");
    setPackErrorMsg("");
    clearZipSelection();
  }

  function startEditingPack(pack: DialoguePack) {
    setEditingPackId(pack.id);
    setTitle(pack.title);
    setVersion(pack.version);
    setReleaseDate(pack.release_date || getTodayDateString());
    setShortDescription(pack.short_description);
    setDetailedDescription(pack.detailed_description || "");
    setCoverImageUrl(pack.cover_image_url || "");
    setIsPublished(pack.is_published);
    setDownloadType(pack.download_type);
    setDownloadUrl(pack.download_url);
    setFileSizeBytes(pack.file_size || null);
    setManualSizeMb(
      pack.file_size
        ? String(Number((pack.file_size / (1024 * 1024)).toFixed(2)))
        : ""
    );
    setPackStatusMsg("");
    setPackErrorMsg("");
    clearZipSelection();

    document
      .getElementById("admin-dialogue-packs")
      ?.scrollIntoView({ behavior: "smooth" });
  }

  function startEditingDescription(pack: DialoguePack) {
    populateDescriptionForm(pack);
    document
      .getElementById("admin-dialogue-descriptions")
      ?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleFolderSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    setZipError("");
    setPackErrorMsg("");
    setZipStage("zipping");
    setZipProgress(0);
    setUploadProgress(0);
    setZipInfoMessage(`Packaging ${files.length} file(s) into ZIP…`);

    try {
      const packaged = await packageFolderToZip(
        files,
        title.trim() || "dialogue-pack",
        (percent) => setZipProgress(percent)
      );

      if (localZipBlobUrl) URL.revokeObjectURL(localZipBlobUrl);
      const objectUrl = URL.createObjectURL(packaged.blob);

      setPackagedZip(packaged);
      setLocalZipBlobUrl(objectUrl);
      setFileSizeBytes(packaged.zipByteSize);
      setZipProgress(100);
      setZipStage("ready");
      setZipInfoMessage(
        `ZIP packaged: ${packaged.fileCount} files across ${packaged.folderCount} folder(s) — Size: ${
          formatBytes(packaged.zipByteSize) || `${packaged.zipByteSize} B`
        }`
      );
    } catch (err: unknown) {
      setZipStage("error");
      setZipError(
        err instanceof Error ? err.message : "Failed to package selected folder."
      );
    }
  }

  async function handlePrebuiltZipSelect(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".zip")) {
      setZipError("Please choose a valid .zip file.");
      return;
    }

    if (localZipBlobUrl) URL.revokeObjectURL(localZipBlobUrl);
    const objectUrl = URL.createObjectURL(file);

    setZipError("");
    setPackErrorMsg("");
    setPackagedZip({
      blob: file,
      suggestedFileName: file.name,
      fileCount: 1,
      folderCount: 0,
      samplePaths: [file.name],
      totalUncompressedBytes: file.size,
      zipByteSize: file.size,
    });
    setLocalZipBlobUrl(objectUrl);
    setFileSizeBytes(file.size);
    setZipProgress(100);
    setUploadProgress(0);
    setZipStage("ready");
    setZipInfoMessage(
      `Ready to upload "${file.name}" (${
        formatBytes(file.size) || `${file.size} B`
      })`
    );
  }

  async function handleUploadPackagedZip() {
    if (!packagedZip) {
      setZipError("Select a folder or .zip file first.");
      return;
    }
    if (zipStage === "uploading") return;

    setZipError("");
    setPackErrorMsg("");
    setZipStage("uploading");
    setUploadProgress(0);

    try {
      // 1. Request presigned PUT URL from verified admin endpoint
      const presignRes = await adminFetch("/api/admin/dialogue-upload-url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fileName: packagedZip.suggestedFileName,
          fileSize: packagedZip.zipByteSize,
        }),
      });

      const presignParsed = await safeParseApiResponse<{
        uploadUrl?: string;
        publicUrl?: string;
      }>(presignRes, "Could not obtain upload URL from server.");
      if (!presignParsed.ok || !presignParsed.data?.uploadUrl || !presignParsed.data?.publicUrl) {
        throw new Error(
          presignParsed.errorMessage || "Could not obtain upload URL from server."
        );
      }
      const presignData = {
        uploadUrl: presignParsed.data.uploadUrl,
        publicUrl: presignParsed.data.publicUrl,
      };

      // 2. Upload generated ZIP directly from browser to S3/R2 with real byte progress
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeUploadXhrRef.current = xhr;

        xhr.open("PUT", presignData.uploadUrl);
        xhr.setRequestHeader("Content-Type", "application/zip");

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
          }
        };

        xhr.onload = () => {
          activeUploadXhrRef.current = null;
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(
              new Error(
                `Storage upload failed with HTTP ${xhr.status}. Verify bucket CORS allows PUT from this origin.`
              )
            );
          }
        };

        xhr.onerror = () => {
          activeUploadXhrRef.current = null;
          reject(
            new Error(
              "Network/CORS error uploading ZIP directly to external storage. Ensure bucket CORS permits PUT requests."
            )
          );
        };

        xhr.onabort = () => {
          activeUploadXhrRef.current = null;
          reject(new Error("Upload cancelled."));
        };

        xhr.send(packagedZip.blob);
      });

      setUploadProgress(100);
      setZipStage("uploaded");
      setDownloadType("uploaded_zip");
      setDownloadUrl(presignData.publicUrl);
      setFileSizeBytes(packagedZip.zipByteSize);
      setZipInfoMessage(
        `✓ ZIP uploaded (${formatBytes(packagedZip.zipByteSize) || `${packagedZip.zipByteSize} B`}). Save the pack below to publish it.`
      );
    } catch (err: unknown) {
      setZipStage("error");
      setZipError(extractDetailedError(err, "ZIP upload failed."));
    }
  }

  function handleCancelUpload() {
    if (activeUploadXhrRef.current) {
      activeUploadXhrRef.current.abort();
      activeUploadXhrRef.current = null;
    }
  }

  async function handleSaveDialoguePack(e: React.FormEvent) {
    e.preventDefault();
    setPackStatusMsg("");
    setPackErrorMsg("");

    const trimmedTitle = title.trim();
    const trimmedShort = shortDescription.trim();
    const trimmedVersion = version.trim();
    const trimmedUrl = downloadUrl.trim();
    const trimmedCover = coverImageUrl.trim();

    if (!trimmedTitle || !trimmedShort || !trimmedVersion) {
      setPackErrorMsg(
        "Title, short description, and version are required."
      );
      return;
    }

    if (!trimmedUrl) {
      setPackErrorMsg(
        downloadType === "uploaded_zip"
          ? "Please upload your generated ZIP first (or switch to Option B to paste an external HTTPS download URL)."
          : "Please enter a valid external HTTPS download URL."
      );
      return;
    }

    const urlCheck = validateExternalDownloadUrl(trimmedUrl);
    if (!urlCheck.isValid) {
      setPackErrorMsg(urlCheck.error || "Invalid HTTPS download URL.");
      return;
    }

    if (trimmedCover) {
      const coverCheck = validateExternalDownloadUrl(trimmedCover);
      if (!coverCheck.isValid) {
        setPackErrorMsg(
          `Cover image URL must be a valid public HTTPS link: ${coverCheck.error}`
        );
        return;
      }
    }

    let computedSizeBytes: number | null = fileSizeBytes;
    if (downloadType === "external_link") {
      const parsedMb = Number(manualSizeMb.trim());
      computedSizeBytes =
        manualSizeMb.trim() !== "" && Number.isFinite(parsedMb) && parsedMb > 0
          ? Math.round(parsedMb * 1024 * 1024)
          : null;
    }

    const packPayload = {
      title: trimmedTitle,
      short_description: trimmedShort,
      detailed_description: detailedDescription.trim() || null,
      version: trimmedVersion,
      release_date: releaseDate || getTodayDateString(),
      download_type: downloadType,
      download_url: trimmedUrl,
      file_size: computedSizeBytes,
      cover_image_url: trimmedCover || null,
      is_published: isPublished,
      ...(!editingPackId ? { is_archived: false } : {}),
    };

    setPackSaving(true);
    try {
      const isEditing = Boolean(editingPackId);
      const targetId = editingPackId;

      const result = await callDialogueEndpoint(
        isEditing ? "PATCH" : "POST",
        isEditing
          ? { id: targetId, mode: "full", ...packPayload }
          : packPayload,
        "Failed to save dialogue pack."
      );

      if (result.pack) {
        mergePackIntoState(result.pack);
      }
      setListError("");

      const defaultMsg = isEditing
        ? `Dialogue pack "${trimmedTitle}" updated successfully.`
        : isPublished
        ? `Dialogue pack "${trimmedTitle}" published! Older packs remain available.`
        : `Dialogue pack "${trimmedTitle}" saved as unpublished draft.`;

      if (!isEditing) {
        resetPackForm();
      }
      setPackStatusMsg(result.message || defaultMsg);
      await fetchPacks();
    } catch (err: unknown) {
      setPackErrorMsg(
        extractDetailedError(err, "Failed to save dialogue pack.")
      );
    } finally {
      setPackSaving(false);
    }
  }

  async function handleSaveDescriptionOnly(e: React.FormEvent) {
    e.preventDefault();
    setDescStatusMsg("");
    setDescErrorMsg("");

    if (!descPackId) {
      setDescErrorMsg("Please select a dialogue pack to update.");
      return;
    }

    const trimmedTitle = descTitle.trim();
    const trimmedShort = descShort.trim();
    const trimmedVersion = descVersion.trim();
    const trimmedCover = descCoverUrl.trim();

    if (!trimmedTitle || !trimmedShort || !trimmedVersion) {
      setDescErrorMsg("Title, short description, and version are required.");
      return;
    }

    if (trimmedCover) {
      const coverCheck = validateExternalDownloadUrl(trimmedCover);
      if (!coverCheck.isValid) {
        setDescErrorMsg(
          `Cover image URL must be a valid public HTTPS link: ${coverCheck.error}`
        );
        return;
      }
    }

    const descPayload = {
      title: trimmedTitle,
      short_description: trimmedShort,
      detailed_description: descDetailed.trim() || null,
      version: trimmedVersion,
      release_date: descReleaseDate || getTodayDateString(),
      cover_image_url: trimmedCover || null,
      is_published: descPublished,
    };

    setDescSaving(true);
    try {
      const result = await callDialogueEndpoint(
        "PATCH",
        { id: descPackId, mode: "description", ...descPayload },
        "Failed to update description."
      );

      if (result.pack) {
        mergePackIntoState(result.pack);
      }
      setDescStatusMsg(
        result.message || "Description updated on the live website."
      );
      await fetchPacks();
    } catch (err: unknown) {
      setDescErrorMsg(
        extractDetailedError(err, "Failed to update description.")
      );
    } finally {
      setDescSaving(false);
    }
  }

  async function handleTogglePackStatus(
    pack: DialoguePack,
    changes: { is_published?: boolean; is_archived?: boolean }
  ) {
    setPackErrorMsg("");
    setPackStatusMsg("");
    try {
      const result = await callDialogueEndpoint(
        "PATCH",
        { id: pack.id, mode: "status", ...changes },
        "Status update failed."
      );

      if (result.pack) {
        mergePackIntoState(result.pack);
        if (descPackId === pack.id) {
          populateDescriptionForm(result.pack);
        }
      }
      await fetchPacks();
    } catch (err: unknown) {
      setPackErrorMsg(
        extractDetailedError(err, "Failed to update pack status.")
      );
    }
  }

  async function handleDeletePack(pack: DialoguePack) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Delete dialogue pack "${pack.title}" (v${pack.version}) permanently? Consider archiving instead if you want to keep it backed up.`
      )
    ) {
      return;
    }

    setPackErrorMsg("");
    setPackStatusMsg("");
    try {
      const res = await adminFetch(
        `/api/admin/dialogues?id=${encodeURIComponent(pack.id)}`,
        { method: "DELETE" }
      );
      const parsed = await safeParseApiResponse(
        res,
        "Failed to delete dialogue pack."
      );
      if (!parsed.ok) {
        setPackErrorMsg(
          parsed.errorMessage || "Failed to delete dialogue pack."
        );
        return;
      }

      setPacks((prev) => prev.filter((item) => item.id !== pack.id));
      if (editingPackId === pack.id) {
        resetPackForm();
      }
      if (descPackId === pack.id) {
        setDescPackId("");
      }
      setPackStatusMsg(`Dialogue pack "${pack.title}" deleted.`);
      await fetchPacks();
    } catch (err: unknown) {
      setPackErrorMsg(
        extractDetailedError(err, "Failed to delete dialogue pack.")
      );
    }
  }

  const filteredPacks = packs.filter((p) => {
    if (filterTab === "active") return !p.is_archived;
    if (filterTab === "published") return p.is_published && !p.is_archived;
    if (filterTab === "drafts") return !p.is_published && !p.is_archived;
    if (filterTab === "archived") return p.is_archived;
    return true;
  });

  const externalUrlValid = downloadUrl.trim()
    ? isValidExternalDownloadUrl(downloadUrl.trim())
    : null;

  return (
    <>
      {/* SECTION: DIALOGUE PACK MANAGEMENT */}
      <section
        id="admin-dialogue-packs"
        className="panel"
        style={{ marginBottom: 24 }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 22 }}>
              {editingPackId
                ? "Edit Dialogue Pack"
                : "Dialogue Pack Management"}
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#64748b" }}>
              Add new dialogue sound packs via Folder-to-ZIP upload or external
              HTTPS URL. Previous dialogue packs and older versions remain
              preserved.
            </p>
          </div>

          <button
            type="button"
            className="button secondary"
            style={{ fontSize: 12, padding: "6px 12px" }}
            onClick={resetPackForm}
          >
            {editingPackId ? "+ Add New Pack" : "Clear Form"}
          </button>
        </div>

        <form onSubmit={handleSaveDialoguePack}>
          <div className="admin-two-col">
            <label>
              Dialogue Pack Title
              <input
                className="field"
                placeholder="e.g. Marathi Dialogue Pack – Vol. 1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={packSaving}
                required
              />
            </label>

            <label>
              Version
              <input
                className="field"
                placeholder="e.g. 1.0"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                disabled={packSaving}
                required
              />
            </label>
          </div>

          <div className="admin-two-col">
            <label>
              Release Date
              <input
                className="field"
                type="date"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                disabled={packSaving}
                required
              />
            </label>

            <label>
              Optional Cover Image URL (HTTPS)
              <input
                className="field"
                type="url"
                placeholder="https://... (optional thumbnail)"
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                disabled={packSaving}
              />
            </label>
          </div>

          <label>
            Short Description
            <input
              className="field"
              placeholder="e.g. Add Marathi dialogue sounds to your Activepad."
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              disabled={packSaving}
              required
            />
          </label>

          <label>
            Detailed Description (optional)
            <textarea
              className="field"
              rows={3}
              placeholder="Include tracklist notes, sample count, audio format, or setup tips…"
              value={detailedDescription}
              onChange={(e) => setDetailedDescription(e.target.value)}
              disabled={packSaving}
            />
          </label>

          {/* DOWNLOAD METHOD SWITCH: OPTION A vs OPTION B */}
          <div style={{ marginTop: 6, marginBottom: 16 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "#0f172a",
                marginBottom: 8,
              }}
            >
              Download Method
            </div>

            <div className="admin-method-tabs">
              <button
                type="button"
                className={`admin-method-tab ${
                  downloadType === "uploaded_zip" ? "is-active" : ""
                }`}
                onClick={() => setDownloadType("uploaded_zip")}
              >
                <strong>Option A – Upload Folder / ZIP</strong>
                <span>Package folder into ZIP & upload directly</span>
              </button>

              <button
                type="button"
                className={`admin-method-tab ${
                  downloadType === "external_link" ? "is-active" : ""
                }`}
                onClick={() => setDownloadType("external_link")}
              >
                <strong>Option B – External Download Link</strong>
                <span>Paste MediaFire, Google Drive, Dropbox, or HTTPS URL</span>
              </button>
            </div>
          </div>

          {downloadType === "uploaded_zip" ? (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                marginBottom: 18,
              }}
            >
              {storageStatus.checked && !storageStatus.configured && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    color: "#92400e",
                    fontSize: 12,
                    marginBottom: 14,
                    lineHeight: 1.5,
                  }}
                >
                  <strong>External Object Storage Setup Required for Cloud Upload:</strong>{" "}
                  Configure Cloudflare R2 or S3-compatible env vars (
                  <code>{storageStatus.missingVars.join(", ")}</code>) so large
                  ZIPs upload directly without hitting Supabase Free (50 MB) or
                  Vercel (4.5 MB) limits. You can still package your folder into
                  a structured ZIP below and download it locally or paste an
                  external URL via Option B.
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 12,
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <label className="button" style={{ fontSize: 12, padding: "10px 14px" }}>
                  Select Sound Pack Folder
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    onChange={handleFolderSelect}
                    disabled={zipStage === "zipping" || zipStage === "uploading"}
                    style={{ display: "none" }}
                  />
                </label>

                <label
                  className="button secondary"
                  style={{ fontSize: 12, padding: "10px 14px" }}
                >
                  Or Select Existing .zip File
                  <input
                    ref={prebuiltZipInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    onChange={handlePrebuiltZipSelect}
                    disabled={zipStage === "zipping" || zipStage === "uploading"}
                    style={{ display: "none" }}
                  />
                </label>

                {packagedZip && zipStage !== "uploading" && (
                  <button
                    type="button"
                    className="button secondary"
                    style={{ fontSize: 12, padding: "9px 12px" }}
                    onClick={clearZipSelection}
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {zipInfoMessage && (
                <p
                  style={{
                    margin: "6px 0 8px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#1e293b",
                  }}
                >
                  {zipInfoMessage}
                </p>
              )}

              {packagedZip && packagedZip.samplePaths.length > 0 && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    fontSize: 11,
                    color: "#475569",
                    marginBottom: 12,
                  }}
                >
                  <strong>Preserved folder structure preview:</strong>
                  <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                    {packagedZip.samplePaths.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                    {packagedZip.fileCount > packagedZip.samplePaths.length && (
                      <li>
                        …and{" "}
                        {packagedZip.fileCount -
                          packagedZip.samplePaths.length}{" "}
                        more file(s)
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* ZIP Creation Progress */}
              {zipStage === "zipping" && (
                <div style={{ marginBottom: 10 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      marginBottom: 4,
                    }}
                  >
                    <span>Creating ZIP archive…</span>
                    <strong>{zipProgress}%</strong>
                  </div>
                  <div className="admin-progress-track">
                    <div
                      className="admin-progress-fill"
                      style={{ width: `${zipProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Upload Progress */}
              {zipStage === "uploading" && (
                <div style={{ marginBottom: 10 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      marginBottom: 4,
                    }}
                  >
                    <span>Uploading ZIP to {storageStatus.providerLabel}…</span>
                    <strong>{uploadProgress}%</strong>
                  </div>
                  <div className="admin-progress-track">
                    <div
                      className="admin-progress-fill is-upload"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Upload / Export Actions */}
              {packagedZip && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  {zipStage === "uploading" ? (
                    <button
                      type="button"
                      className="button secondary"
                      style={{ fontSize: 12, padding: "9px 14px", color: "#dc2626" }}
                      onClick={handleCancelUpload}
                    >
                      Cancel Upload
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button"
                      style={{
                        fontSize: 12,
                        padding: "9px 14px",
                        background: "#0f766e",
                      }}
                      onClick={() => void handleUploadPackagedZip()}
                      disabled={!storageStatus.configured}
                      title={
                        !storageStatus.configured
                          ? "Configure S3/R2 storage environment variables to enable cloud upload"
                          : "Upload packaged ZIP to external storage"
                      }
                    >
                      Upload ZIP to Cloud Storage (
                      {formatBytes(packagedZip.zipByteSize)})
                    </button>
                  )}

                  {localZipBlobUrl && (
                    <a
                      href={localZipBlobUrl}
                      download={packagedZip.suggestedFileName}
                      className="button secondary"
                      style={{ fontSize: 12, padding: "9px 14px" }}
                    >
                      Save Generated .zip to Computer
                    </a>
                  )}
                </div>
              )}

              {zipError && (
                <p style={{ color: "#dc2626", fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                  {zipError}
                </p>
              )}

              <div style={{ marginTop: 14 }}>
                <label>
                  Saved Uploaded ZIP Download URL
                  <input
                    className="field"
                    type="url"
                    placeholder="Populated automatically after cloud ZIP upload completes (https://...)"
                    value={downloadUrl}
                    onChange={(e) => setDownloadUrl(e.target.value)}
                    disabled={packSaving}
                    style={{ marginBottom: 4 }}
                  />
                </label>
                {fileSizeBytes ? (
                  <span style={{ fontSize: 12, color: "#475569" }}>
                    Recorded ZIP size: <strong>{formatBytes(fileSizeBytes)}</strong>
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                marginBottom: 18,
              }}
            >
              <label>
                External HTTPS Download URL
                <input
                  className="field"
                  type="url"
                  placeholder="https://... (MediaFire, Google Drive, Dropbox, R2, or any HTTPS link)"
                  value={downloadUrl}
                  onChange={(e) => setDownloadUrl(e.target.value)}
                  disabled={packSaving}
                />
              </label>

              {downloadUrl.trim() && (
                <div
                  style={{
                    marginTop: -10,
                    marginBottom: 12,
                    fontSize: 12,
                    fontWeight: 600,
                    color: externalUrlValid ? "#16a34a" : "#dc2626",
                  }}
                >
                  {externalUrlValid
                    ? "✓ Valid HTTPS URL (saved exactly as entered without modification)"
                    : "⚠ Please enter a valid HTTPS link (e.g. https://...)"}
                </div>
              )}

              <label>
                Optional File Size (MB)
                <input
                  className="field"
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 48.5 (optional display badge on website)"
                  value={manualSizeMb}
                  onChange={(e) => setManualSizeMb(e.target.value)}
                  disabled={packSaving}
                  style={{ marginBottom: 0 }}
                />
              </label>
            </div>
          )}

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              margin: "8px 0 18px",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              disabled={packSaving}
              style={{ width: 17, height: 17, cursor: "pointer" }}
            />
            <span style={{ fontSize: 13, color: "#1e293b" }}>
              <strong>Publish on public website</strong> (keeps all other
              published dialogue packs live)
            </span>
          </label>

          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <button
              className="button"
              type="submit"
              disabled={packSaving || zipStage === "uploading"}
            >
              {packSaving
                ? "Saving…"
                : editingPackId
                ? "Update Dialogue Pack"
                : "Save Dialogue Pack"}
            </button>

            {editingPackId && (
              <button
                type="button"
                className="button secondary"
                onClick={resetPackForm}
                disabled={packSaving}
              >
                Cancel Edit
              </button>
            )}
          </div>

          {packStatusMsg && (
            <div
              style={{
                marginTop: 14,
                padding: "12px 16px",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: 10,
                color: "#166534",
                fontSize: 13,
              }}
            >
              {packStatusMsg}{" "}
              <Link
                href="/#dialogues"
                style={{
                  color: "#15803d",
                  fontWeight: 700,
                  textDecoration: "underline",
                  marginLeft: 8,
                }}
              >
                View Dialogue Sounds section →
              </Link>
            </div>
          )}

          {packErrorMsg && (
            <div
              style={{
                marginTop: 14,
                padding: "12px 16px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 10,
                color: "#b91c1c",
                fontSize: 13,
              }}
            >
              {packErrorMsg}
            </div>
          )}
        </form>

        {/* DIALOGUE PACKS INVENTORY TABLE */}
        <div style={{ marginTop: 32 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              marginBottom: 12,
            }}
          >
            <h3 style={{ fontSize: 17, margin: 0 }}>
              Saved Dialogue Packs ({packs.length})
            </h3>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  ["active", "Active"],
                  ["published", "Published"],
                  ["drafts", "Unpublished"],
                  ["archived", "Archived"],
                  ["all", "All"],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  className={
                    filterTab === tabKey ? "button" : "button secondary"
                  }
                  style={{ fontSize: 11, padding: "5px 10px" }}
                  onClick={() => setFilterTab(tabKey)}
                >
                  {tabLabel}
                </button>
              ))}
              <button
                type="button"
                className="button secondary"
                style={{ fontSize: 11, padding: "5px 10px" }}
                onClick={() => void fetchPacks()}
                disabled={loadingPacks}
              >
                {loadingPacks ? "Refreshing…" : "↻"}
              </button>
            </div>
          </div>

          {listError && (
            <div
              style={{
                marginBottom: 14,
                padding: "10px 14px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 8,
                color: "#b91c1c",
                fontSize: 12,
              }}
            >
              {listError}
            </div>
          )}

          {loadingPacks && packs.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Loading dialogue packs…
            </p>
          ) : filteredPacks.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              No dialogue packs in this view.
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 13,
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr
                    style={{
                      borderBottom: "1px solid #e2e8f0",
                      color: "#64748b",
                    }}
                  >
                    <th style={{ padding: "8px 6px" }}>Pack / Version</th>
                    <th style={{ padding: "8px 6px" }}>Source & Size</th>
                    <th style={{ padding: "8px 6px" }}>Status</th>
                    <th style={{ padding: "8px 6px", textAlign: "right" }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPacks.map((pack) => {
                    const sizeText = formatBytes(pack.file_size);
                    return (
                      <tr
                        key={pack.id}
                        style={{
                          borderBottom: "1px solid #f1f5f9",
                          opacity: pack.is_archived ? 0.72 : 1,
                        }}
                      >
                        <td style={{ padding: "10px 6px" }}>
                          <strong>{pack.title}</strong>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                            v{pack.version} · {formatUtcDate(pack.release_date)}
                            {typeof pack.download_count === "number" &&
                            pack.download_count > 0
                              ? ` · ${pack.download_count} downloads`
                              : ""}
                          </div>
                        </td>
                        <td style={{ padding: "10px 6px", maxWidth: 220 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#334155" }}>
                            {pack.download_type === "uploaded_zip"
                              ? "Uploaded ZIP"
                              : "External URL"}
                            {sizeText ? ` · ${sizeText}` : ""}
                          </div>
                          <a
                            href={pack.download_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              color: "#2563eb",
                              textDecoration: "underline",
                              fontSize: 11,
                              display: "inline-block",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              maxWidth: 210,
                            }}
                            title={pack.download_url}
                          >
                            {pack.download_url}
                          </a>
                        </td>
                        <td style={{ padding: "10px 6px" }}>
                          {pack.is_archived ? (
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                background: "#f1f5f9",
                                color: "#475569",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              Archived
                            </span>
                          ) : pack.is_published ? (
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                background: "#dcfce7",
                                color: "#166534",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              PUBLISHED
                            </span>
                          ) : (
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                background: "#fef9c3",
                                color: "#854d0e",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              Unpublished
                            </span>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "10px 6px",
                            textAlign: "right",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "4px 8px", fontSize: 11, marginRight: 5 }}
                            onClick={() => startEditingPack(pack)}
                          >
                            Edit Pack
                          </button>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "4px 8px", fontSize: 11, marginRight: 5 }}
                            onClick={() => startEditingDescription(pack)}
                          >
                            Edit Desc
                          </button>
                          {!pack.is_archived && (
                            <button
                              type="button"
                              className="button secondary"
                              style={{
                                padding: "4px 8px",
                                fontSize: 11,
                                marginRight: 5,
                                color: pack.is_published ? "#b45309" : "#15803d",
                              }}
                              onClick={() =>
                                void handleTogglePackStatus(pack, {
                                  is_published: !pack.is_published,
                                })
                              }
                            >
                              {pack.is_published ? "Unpublish" : "Publish"}
                            </button>
                          )}
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "4px 8px", fontSize: 11, marginRight: 5 }}
                            onClick={() =>
                              void handleTogglePackStatus(pack, {
                                is_archived: !pack.is_archived,
                                ...(!pack.is_archived
                                  ? { is_published: false }
                                  : {}),
                              })
                            }
                          >
                            {pack.is_archived ? "Restore" : "Archive"}
                          </button>
                          <button
                            type="button"
                            className="button secondary"
                            style={{
                              padding: "4px 8px",
                              fontSize: 11,
                              color: "#b91c1c",
                            }}
                            onClick={() => void handleDeletePack(pack)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* SECTION: DIALOGUE DESCRIPTION MANAGEMENT */}
      <section
        id="admin-dialogue-descriptions"
        className="panel"
        style={{ marginBottom: 24 }}
      >
        <div style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>
            Dialogue Description Management
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#64748b" }}>
            Update the title, short description, detailed description, version,
            release date, or publish status shown on the public website without
            re-uploading the ZIP file.
          </p>
        </div>

        {packs.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>
            Add your first dialogue pack above to edit its description here.
          </p>
        ) : (
          <form onSubmit={handleSaveDescriptionOnly}>
            <label>
              Select Dialogue Pack
              <select
                className="field"
                value={descPackId}
                onChange={(e) => {
                  const chosen = packs.find((p) => p.id === e.target.value);
                  if (chosen) populateDescriptionForm(chosen);
                }}
              >
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} (v{p.version}){p.is_archived ? " [Archived]" : !p.is_published ? " [Unpublished]" : ""}
                  </option>
                ))}
              </select>
            </label>

            <div className="admin-two-col">
              <label>
                Dialogue Pack Title
                <input
                  className="field"
                  value={descTitle}
                  onChange={(e) => setDescTitle(e.target.value)}
                  disabled={descSaving}
                  required
                />
              </label>

              <label>
                Version
                <input
                  className="field"
                  value={descVersion}
                  onChange={(e) => setDescVersion(e.target.value)}
                  disabled={descSaving}
                  required
                />
              </label>
            </div>

            <div className="admin-two-col">
              <label>
                Release Date
                <input
                  className="field"
                  type="date"
                  value={descReleaseDate}
                  onChange={(e) => setDescReleaseDate(e.target.value)}
                  disabled={descSaving}
                  required
                />
              </label>

              <label>
                Cover Image URL (optional HTTPS)
                <input
                  className="field"
                  type="url"
                  placeholder="https://..."
                  value={descCoverUrl}
                  onChange={(e) => setDescCoverUrl(e.target.value)}
                  disabled={descSaving}
                />
              </label>
            </div>

            <label>
              Short Description
              <input
                className="field"
                value={descShort}
                onChange={(e) => setDescShort(e.target.value)}
                disabled={descSaving}
                required
              />
            </label>

            <label>
              Detailed Description (optional)
              <textarea
                className="field"
                rows={4}
                placeholder="Write longer details shown when visitors expand Pack details…"
                value={descDetailed}
                onChange={(e) => setDescDetailed(e.target.value)}
                disabled={descSaving}
              />
            </label>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                margin: "6px 0 18px",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={descPublished}
                onChange={(e) => setDescPublished(e.target.checked)}
                disabled={descSaving}
                style={{ width: 17, height: 17, cursor: "pointer" }}
              />
              <span style={{ fontSize: 13, color: "#1e293b" }}>
                <strong>Published on user panel</strong> (existing ZIP / external
                download URL remains unchanged)
              </span>
            </label>

            <button className="button" type="submit" disabled={descSaving}>
              {descSaving ? "Updating Description…" : "Save / Update Description"}
            </button>

            {descStatusMsg && (
              <div
                style={{
                  marginTop: 14,
                  padding: "12px 16px",
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  borderRadius: 10,
                  color: "#166534",
                  fontSize: 13,
                }}
              >
                {descStatusMsg}
              </div>
            )}

            {descErrorMsg && (
              <div
                style={{
                  marginTop: 14,
                  padding: "12px 16px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 10,
                  color: "#b91c1c",
                  fontSize: 13,
                }}
              >
                {descErrorMsg}
              </div>
            )}
          </form>
        )}
      </section>
    </>
  );
}
