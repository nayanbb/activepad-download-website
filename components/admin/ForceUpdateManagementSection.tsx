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
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RotateCw,
  Save,
  ShieldAlert,
} from "lucide-react";
import type { MandatoryAppUpdateSettings } from "@/lib/mandatory-update-config";

export default function ForceUpdateManagementSection() {
  const [updateEnabled, setUpdateEnabled] = useState(false);
  const [updateMessage, setUpdateMessage] = useState(
    "A new version of Activepad Max is available. Please update to continue using the application."
  );
  const [updateUrl, setUpdateUrl] = useState("");
  const [minVersionCode, setMinVersionCode] = useState("1");
  const [latestVersionName, setLatestVersionName] = useState("1.0.0");
  const [latestVersionCode, setLatestVersionCode] = useState("1");

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [saveError, setSaveError] = useState("");
  const [urlValidationError, setUrlValidationError] = useState("");
  const [tableMissingHint, setTableMissingHint] = useState("");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setSaveError("");
    setTableMissingHint("");

    try {
      const res = await adminFetch("/api/admin/mandatory-update");
      const parsed = await safeParseApiResponse<{
        settings?: MandatoryAppUpdateSettings;
        tableMissing?: boolean;
        hint?: string;
      }>(res, "Failed to load Force Update settings.");

      if (!parsed.ok || !parsed.data) {
        setSaveError(
          parsed.errorMessage || "Failed to load Force Update settings."
        );
        return;
      }

      if (parsed.data.tableMissing && parsed.data.hint) {
        setTableMissingHint(parsed.data.hint);
      }

      const s = parsed.data.settings;
      if (s) {
        setUpdateEnabled(Boolean(s.update_enabled));
        setUpdateMessage(
          s.update_message ||
            "A new version of Activepad Max is available. Please update to continue using the application."
        );
        setUpdateUrl(s.update_url || "");
        setMinVersionCode(String(s.minimum_supported_version_code || 1));
        setLatestVersionName(s.latest_version_name || "1.0.0");
        setLatestVersionCode(String(s.latest_version_code || 1));
        if (s.updated_at) {
          setLastSavedAt(new Date(s.updated_at).toLocaleString());
        }
      }
    } catch (err) {
      setSaveError(
        extractDetailedError(err, "Network error loading Force Update settings.")
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleUrlChange = (value: string) => {
    setUpdateUrl(value);
    setSaveStatus("");
    setSaveError("");

    const trimmed = value.trim();
    if (!trimmed) {
      if (updateEnabled) {
        setUrlValidationError(
          "A valid HTTPS APK download URL is required when Force Update is ON."
        );
      } else {
        setUrlValidationError("");
      }
      return;
    }

    const v = validateExternalDownloadUrl(trimmed);
    setUrlValidationError(v.isValid ? "" : v.error || "Invalid HTTPS URL.");
  };

  const handleToggle = (checked: boolean) => {
    setUpdateEnabled(checked);
    setSaveStatus("");
    setSaveError("");

    const trimmed = updateUrl.trim();
    if (checked && !trimmed) {
      setUrlValidationError(
        "Please enter a valid HTTPS APK download URL before enabling Force Update."
      );
    } else if (checked && trimmed) {
      const v = validateExternalDownloadUrl(trimmed);
      setUrlValidationError(v.isValid ? "" : v.error || "Invalid HTTPS URL.");
    } else {
      setUrlValidationError("");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveStatus("");
    setSaveError("");

    const trimmedUrl = updateUrl.trim();
    const trimmedMessage = updateMessage.trim();
    const parsedMinCode = Number(minVersionCode);
    const parsedLatestCode = Number(latestVersionCode);

    if (!Number.isInteger(parsedMinCode) || parsedMinCode < 1) {
      setSaveError(
        "Minimum supported versionCode must be a whole number >= 1."
      );
      return;
    }

    if (updateEnabled) {
      if (!trimmedMessage) {
        setSaveError("Update message is required when Force Update is ON.");
        return;
      }
      if (!trimmedUrl) {
        setSaveError(
          "Direct APK download URL is required when Force Update is ON."
        );
        return;
      }
      const v = validateExternalDownloadUrl(trimmedUrl);
      if (!v.isValid) {
        setSaveError(v.error || "Please enter a valid HTTPS APK download URL.");
        return;
      }
    } else if (trimmedUrl) {
      const v = validateExternalDownloadUrl(trimmedUrl);
      if (!v.isValid) {
        setSaveError(v.error || "APK download URL must be a valid HTTPS URL.");
        return;
      }
    }

    setIsSaving(true);
    setSaveStatus("Saving Force Update configuration…");

    try {
      const res = await adminFetch("/api/admin/mandatory-update", {
        method: "POST",
        body: JSON.stringify({
          update_enabled: updateEnabled,
          update_message: trimmedMessage,
          update_url: trimmedUrl,
          minimum_supported_version_code: parsedMinCode,
          latest_version_name: latestVersionName.trim() || "1.0.0",
          latest_version_code:
            Number.isInteger(parsedLatestCode) && parsedLatestCode >= 1
              ? Math.max(parsedLatestCode, parsedMinCode)
              : parsedMinCode,
        }),
      });

      const parsed = await safeParseApiResponse<{
        settings?: MandatoryAppUpdateSettings;
        message?: string;
      }>(res, "Failed to save Force Update settings.");

      if (!parsed.ok) {
        setSaveError(
          parsed.errorMessage || "Failed to save Force Update settings."
        );
        setSaveStatus("");
        return;
      }

      setSaveStatus(
        parsed.data?.message ||
          (updateEnabled
            ? "Force Update is now ON for outdated Android app versions."
            : "Force Update is now OFF.")
      );

      if (parsed.data?.settings) {
        setMinVersionCode(
          String(parsed.data.settings.minimum_supported_version_code)
        );
        setLatestVersionCode(String(parsed.data.settings.latest_version_code));
        setLatestVersionName(parsed.data.settings.latest_version_name);
        if (parsed.data.settings.updated_at) {
          setLastSavedAt(
            new Date(parsed.data.settings.updated_at).toLocaleString()
          );
        }
      }
    } catch (err) {
      setSaveError(
        extractDetailedError(err, "Unexpected error saving Force Update.")
      );
      setSaveStatus("");
    } finally {
      setIsSaving(false);
    }
  };

  const isUrlValid = isValidExternalDownloadUrl(updateUrl.trim());

  return (
    <section
      id="admin-force-update"
      className="panel"
      style={{ marginBottom: 24 }}
    >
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
            <h2 style={{ margin: 0, fontSize: 22 }}>
              Force Update (Android App)
            </h2>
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
                background: updateEnabled
                  ? "rgba(245, 158, 11, 0.16)"
                  : "rgba(148, 163, 184, 0.15)",
                color: updateEnabled ? "#fbbf24" : "#94a3b8",
                border: `1px solid ${
                  updateEnabled
                    ? "rgba(245, 158, 11, 0.35)"
                    : "rgba(148, 163, 184, 0.3)"
                }`,
              }}
            >
              <ShieldAlert size={12} />
              {updateEnabled
                ? `FORCE UPDATE ON (MIN CODE ${minVersionCode || 1})`
                : "FORCE UPDATE OFF"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
            Require outdated Activepad Max Android APKs (below minimum
            versionCode) to update before entering the app.
          </p>
        </div>

        <button
          type="button"
          className="button secondary"
          style={{
            fontSize: 12,
            padding: "6px 12px",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
          onClick={() => void loadSettings()}
          disabled={isLoading || isSaving}
        >
          <RotateCw size={13} className={isLoading ? "spin" : ""} />
          {isLoading ? "Refreshing…" : "Reload"}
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
          <div style={{ maxWidth: 560 }}>
            <strong style={{ fontSize: 15, color: "#fff", display: "block" }}>
              Force Update Status
            </strong>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
              When <strong>ON</strong>, Android devices with{" "}
              <code>versionCode &lt; minimum_supported_version_code</code>{" "}
              cannot bypass the mandatory update screen. When{" "}
              <strong>OFF</strong>, all app versions work normally.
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
                color: updateEnabled ? "#fbbf24" : "#94a3b8",
              }}
            >
              {updateEnabled ? "ON" : "OFF"}
            </span>
            <input
              type="checkbox"
              checked={updateEnabled}
              onChange={(e) => handleToggle(e.target.checked)}
              disabled={isSaving}
              style={{
                width: 22,
                height: 22,
                accentColor: "#f59e0b",
                cursor: "pointer",
              }}
            />
          </label>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr",
            gap: 16,
            marginBottom: 16,
          }}
        >
          <label>
            Update Message
            <textarea
              className="field"
              rows={3}
              placeholder="A new version of Activepad Max is available. Please update to continue using the application."
              value={updateMessage}
              onChange={(e) => {
                setUpdateMessage(e.target.value);
                setSaveStatus("");
                setSaveError("");
              }}
              disabled={isSaving}
              style={{ marginTop: 6, resize: "vertical" }}
            />
          </label>

          <label>
            <span
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>Direct APK Download URL (HTTPS)</span>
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
              placeholder="https://www.mediafire.com/file/.../Activepad_Max.apk/file"
              value={updateUrl}
              onChange={(e) => handleUrlChange(e.target.value)}
              disabled={isSaving}
              style={{
                marginTop: 6,
                borderColor: urlValidationError
                  ? "#f43f5e"
                  : isUrlValid
                  ? "#10b981"
                  : undefined,
              }}
            />
          </label>

          {urlValidationError && (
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
              <AlertTriangle size={13} /> {urlValidationError}
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 16,
            }}
          >
            <label>
              Minimum Supported versionCode
              <input
                className="field"
                type="number"
                min={1}
                step={1}
                value={minVersionCode}
                onChange={(e) => {
                  setMinVersionCode(e.target.value);
                  setSaveStatus("");
                  setSaveError("");
                }}
                disabled={isSaving}
                style={{ marginTop: 6 }}
              />
            </label>

            <label>
              Latest Version Name (display)
              <input
                className="field"
                type="text"
                placeholder="1.0.0"
                value={latestVersionName}
                onChange={(e) => setLatestVersionName(e.target.value)}
                disabled={isSaving}
                style={{ marginTop: 6 }}
              />
            </label>

            <label>
              Latest Version Code (metadata)
              <input
                className="field"
                type="number"
                min={1}
                step={1}
                value={latestVersionCode}
                onChange={(e) => setLatestVersionCode(e.target.value)}
                disabled={isSaving}
                style={{ marginTop: 6 }}
              />
            </label>
          </div>
        </div>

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
            {lastSavedAt
              ? `Last saved: ${lastSavedAt}`
              : "Changes apply immediately on next app launch/resume"}
          </div>

          <button
            type="submit"
            className="button"
            disabled={isSaving || (updateEnabled && !isUrlValid)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              minWidth: 160,
              justifyContent: "center",
              background: updateEnabled
                ? "linear-gradient(110deg,#d97706,#f59e0b)"
                : undefined,
            }}
          >
            <Save size={16} />
            {isSaving ? "Saving…" : "SAVE"}
          </button>
        </div>
      </form>
    </section>
  );
}
