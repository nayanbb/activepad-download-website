"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminFetch,
  extractDetailedError,
  safeParseApiResponse,
} from "@/lib/admin-client-api";
import {
  validateExternalDownloadUrl,
  isValidExternalDownloadUrl,
} from "@/lib/url-validator";
import {
  Sparkles,
  ExternalLink,
  Save,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Power,
  Layers,
} from "lucide-react";
import type { AppUpdateSettings } from "@/lib/app-update-config";

export default function AppUpdateManagementSection() {
  const [isEnabled, setIsEnabled] = useState(false);
  const [updateUrl, setUpdateUrl] = useState("");
  const [buttonText, setButtonText] = useState("Update APK");
  const [versionHint, setVersionHint] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [saveError, setSaveError] = useState("");
  const [validationError, setValidationError] = useState("");
  const [tableMissingHint, setTableMissingHint] = useState("");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Load saved settings from server
  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setSaveError("");
    setTableMissingHint("");

    try {
      const res = await adminFetch("/api/admin/app-update");
      const parsed = await safeParseApiResponse<{
        settings?: AppUpdateSettings;
        tableMissing?: boolean;
        hint?: string;
      }>(res, "Failed to load update settings.");

      if (!parsed.ok || !parsed.data) {
        setSaveError(parsed.errorMessage || "Failed to load update settings.");
        return;
      }

      if (parsed.data.tableMissing && parsed.data.hint) {
        setTableMissingHint(parsed.data.hint);
      }

      const s = parsed.data.settings;
      if (s) {
        setIsEnabled(Boolean(s.is_enabled));
        setUpdateUrl(s.update_url || "");
        setButtonText(s.button_text || "Update APK");
        setVersionHint(s.version_hint || "");
        if (s.updated_at) {
          setLastSavedAt(new Date(s.updated_at).toLocaleString());
        }
      }
    } catch (err) {
      setSaveError(
        extractDetailedError(err, "Network error loading update settings.")
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Live URL validation
  const handleUrlChange = (value: string) => {
    setUpdateUrl(value);
    setSaveStatus("");
    setSaveError("");

    const trimmed = value.trim();
    if (!trimmed) {
      if (isEnabled) {
        setValidationError("A valid HTTPS download URL is required when enabled.");
      } else {
        setValidationError("");
      }
      return;
    }

    const validation = validateExternalDownloadUrl(trimmed);
    if (!validation.isValid) {
      setValidationError(validation.error || "Please enter a valid HTTPS URL.");
    } else {
      setValidationError("");
    }
  };

  const handleToggle = (nextChecked: boolean) => {
    setIsEnabled(nextChecked);
    setSaveStatus("");
    setSaveError("");

    if (nextChecked && !updateUrl.trim()) {
      setValidationError("Please paste an HTTPS download URL before enabling.");
    } else if (nextChecked && updateUrl.trim()) {
      const v = validateExternalDownloadUrl(updateUrl.trim());
      setValidationError(v.isValid ? "" : v.error || "Invalid URL");
    } else {
      setValidationError("");
    }
  };

  // Save Settings handler
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveStatus("");
    setSaveError("");

    const trimmedUrl = updateUrl.trim();

    if (isEnabled) {
      if (!trimmedUrl) {
        setSaveError("Update APK download URL is required when the button is enabled.");
        return;
      }
      const validation = validateExternalDownloadUrl(trimmedUrl);
      if (!validation.isValid) {
        setSaveError(
          validation.error ||
            "Please provide a valid HTTPS download URL (MediaFire, Google Drive, Dropbox, etc.)."
        );
        return;
      }
    } else if (trimmedUrl) {
      const validation = validateExternalDownloadUrl(trimmedUrl);
      if (!validation.isValid) {
        setSaveError(validation.error || "Draft URL must be a valid HTTPS URL.");
        return;
      }
    }

    setIsSaving(true);
    setSaveStatus("Saving update settings securely…");

    try {
      const res = await adminFetch("/api/admin/app-update", {
        method: "POST",
        body: JSON.stringify({
          update_enabled: isEnabled,
          update_download_url: trimmedUrl,
          is_enabled: isEnabled,
          update_url: trimmedUrl,
          button_text: buttonText.trim() || "Update APK",
          version_hint: versionHint.trim() || null,
        }),
      });

      const parsed = await safeParseApiResponse<{
        settings?: AppUpdateSettings;
        message?: string;
      }>(res, "Failed to save update settings.");

      if (!parsed.ok) {
        setSaveError(parsed.errorMessage || "Failed to save update settings.");
        setSaveStatus("");
        return;
      }

      setSaveStatus(
        parsed.data?.message ||
          (isEnabled
            ? "✓ Update APK button is now visible on the website."
            : "✓ Update APK button is now hidden from the website.")
      );

      if (parsed.data?.settings?.updated_at) {
        setLastSavedAt(new Date(parsed.data.settings.updated_at).toLocaleString());
      }
    } catch (err) {
      setSaveError(
        extractDetailedError(err, "Unexpected error saving update settings.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const isUrlValid = isValidExternalDownloadUrl(updateUrl.trim());

  return (
    <section id="admin-update-apk" className="panel" style={{ marginBottom: 24 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 22 }}>Update APK Settings</h2>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 10px",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.5,
                background: isEnabled
                  ? "rgba(16, 185, 129, 0.15)"
                  : "rgba(148, 163, 184, 0.15)",
                color: isEnabled ? "#34d399" : "#94a3b8",
                border: `1px solid ${
                  isEnabled ? "rgba(16, 185, 129, 0.3)" : "rgba(148, 163, 184, 0.3)"
                }`,
              }}
            >
              <Power size={11} />
              {isEnabled ? "BUTTON IS ACTIVE (PUBLIC)" : "BUTTON IS HIDDEN"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
            Configure a dedicated &ldquo;Update APK&rdquo; button displayed beside
            the Download button for existing Activepad Max users.
          </p>
        </div>

        <button
          type="button"
          className="button secondary"
          style={{ fontSize: 12, padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: 6 }}
          onClick={() => void loadSettings()}
          disabled={isLoading || isSaving}
        >
          <RotateCw size={13} className={isLoading ? "spin" : ""} />
          {isLoading ? "Refreshing…" : "Reload Settings"}
        </button>
      </div>

      {tableMissingHint && (
        <div
          style={{
            background: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            borderRadius: 8,
            padding: "10px 14px",
            marginBottom: 16,
            color: "#fbbf24",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <AlertTriangle size={18} />
          <span>{tableMissingHint}</span>
        </div>
      )}

      <form onSubmit={handleSave}>
        {/* Visibility Toggle Card */}
        <div
          style={{
            background: "rgba(255, 255, 255, 0.02)",
            border: "1px solid rgba(255, 255, 255, 0.08)",
            borderRadius: 12,
            padding: "16px 20px",
            marginBottom: 20,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ maxWidth: 540 }}>
            <strong style={{ fontSize: 15, color: "#fff", display: "block" }}>
              Public Update APK Button Visibility
            </strong>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
              When turned <strong>ON</strong>, visitors see a separate &ldquo;Update APK&rdquo;
              button beside the Download APK button on the homepage. When <strong>OFF</strong>,
              the update button is completely hidden from public visitors.
            </p>
          </div>

          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              cursor: "pointer",
              userSelect: "none",
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: isEnabled ? "#38bdf8" : "#94a3b8",
              }}
            >
              {isEnabled ? "ON (Visible)" : "OFF (Hidden)"}
            </span>
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => handleToggle(e.target.checked)}
              disabled={isSaving}
              style={{
                width: 22,
                height: 22,
                accentColor: "#0284c7",
                cursor: "pointer",
              }}
            />
          </label>
        </div>

        {/* Input Fields Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 16, marginBottom: 16 }}>
          <label>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>
                Update APK Download Link (HTTPS){" "}
                <span style={{ color: isEnabled ? "#f43f5e" : "#94a3b8" }}>
                  {isEnabled ? "(Required while enabled)" : "(Optional draft)"}
                </span>
              </span>
              {isUrlValid && (
                <a
                  href={updateUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: 12,
                    color: "#38bdf8",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    textDecoration: "underline",
                  }}
                >
                  <ExternalLink size={12} /> Test Link
                </a>
              )}
            </span>
            <input
              className="field"
              type="url"
              placeholder="e.g. https://www.mediafire.com/file/.../Activepad_Max_Update.apk or Google Drive link"
              value={updateUrl}
              onChange={(e) => handleUrlChange(e.target.value)}
              disabled={isSaving}
              style={{
                marginTop: 6,
                borderColor: validationError ? "#f43f5e" : isUrlValid ? "#10b981" : undefined,
              }}
            />
          </label>

          {validationError && (
            <div
              style={{
                color: "#f43f5e",
                fontSize: 12,
                marginTop: -8,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <AlertTriangle size={13} /> {validationError}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <label>
              Button Label Text (optional)
              <input
                className="field"
                placeholder="Update APK"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                disabled={isSaving}
                style={{ marginTop: 6 }}
              />
            </label>

            <label>
              Target Version or Note (optional)
              <input
                className="field"
                placeholder="e.g. v2.1 (Performance Fixes)"
                value={versionHint}
                onChange={(e) => setVersionHint(e.target.value)}
                disabled={isSaving}
                style={{ marginTop: 6 }}
              />
            </label>
          </div>
        </div>

        {/* Status and Feedback Messages */}
        {saveStatus && (
          <div
            style={{
              background: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: "#34d399",
              padding: "10px 14px",
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <CheckCircle2 size={16} />
            <span>{saveStatus}</span>
          </div>
        )}

        {saveError && (
          <div
            style={{
              background: "rgba(244, 63, 94, 0.12)",
              border: "1px solid rgba(244, 63, 94, 0.35)",
              color: "#fb7185",
              padding: "10px 14px",
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <AlertTriangle size={16} />
            <span>{saveError}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            paddingTop: 16,
          }}
        >
          <div style={{ fontSize: 12, color: "#64748b" }}>
            {lastSavedAt ? `Last saved: ${lastSavedAt}` : "Settings persist across all sessions"}
          </div>

          <button
            type="submit"
            className="button"
            disabled={isSaving || (isEnabled && !isUrlValid)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              minWidth: 160,
              justifyContent: "center",
              background: isEnabled
                ? "linear-gradient(110deg,#0284c7,#38bdf8)"
                : undefined,
            }}
          >
            <Save size={16} />
            {isSaving ? "Saving Settings…" : "Save Settings"}
          </button>
        </div>
      </form>
    </section>
  );
}
