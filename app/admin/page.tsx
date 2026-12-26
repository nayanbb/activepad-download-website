"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ADMIN_UNAUTHORIZED_EVENT,
  adminFetch,
  clearAdminCsrfToken,
  extractDetailedError,
  safeParseApiResponse,
  setAdminCsrfToken,
} from "@/lib/admin-client-api";
import {
  validateExternalDownloadUrl,
  isValidExternalDownloadUrl,
} from "@/lib/url-validator";
import ContinuityPanel from "@/components/admin/ContinuityPanel";
import DialogueManagementPanel from "@/components/admin/DialogueManagementPanel";
import VisitorStatsPanel from "@/components/admin/VisitorStatsPanel";
import AppUpdateManagementSection from "@/components/admin/AppUpdateManagementSection";
import ForceUpdateManagementSection from "@/components/admin/ForceUpdateManagementSection";

type ReleaseRecord = {
  id: string;
  version: string;
  version_name?: string | null;
  download_url?: string | null;
  file_path: string;
  release_notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
};

export default function Admin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  // --- Universal External APK Download Management State ---
  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [versionName, setVersionName] = useState("");
  const [versionNumber, setVersionNumber] = useState("");
  const [externalDownloadUrl, setExternalDownloadUrl] = useState("");
  const [releaseNotes, setReleaseNotes] = useState("");
  const [isReleaseActive, setIsReleaseActive] = useState(true);

  const [saveStatus, setSaveStatus] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const fetchReleases = useCallback(async () => {
    setLoadingReleases(true);
    setFetchError("");
    try {
      const res = await adminFetch("/api/admin/release");
      const parsed = await safeParseApiResponse<{ releases?: ReleaseRecord[] }>(
        res,
        "Failed to load releases."
      );
      if (!parsed.ok || !parsed.data) {
        setFetchError(parsed.errorMessage || "Failed to load releases.");
        return;
      }
      setReleases((parsed.data.releases || []) as ReleaseRecord[]);
    } catch (err: unknown) {
      setFetchError(
        extractDetailedError(err, "Network error loading releases.")
      );
    } finally {
      setLoadingReleases(false);
    }
  }, []);

  // Verify HTTP-only server session cookie on mount & subscribe to automatic expiry notifications
  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const res = await fetch("/api/admin/session", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          configReady?: boolean;
          configError?: string;
          username?: string;
          csrfToken?: string;
          expired?: boolean;
        };

        if (!active) return;

        if (data?.configReady === false && data?.configError) {
          setSaveError(data.configError);
        }

        if (data?.authenticated && data?.username) {
          setAdminCsrfToken(data.csrfToken || "");
          setUser(data.username);
          void fetchReleases();
        } else {
          clearAdminCsrfToken();
          setUser(null);
          if (data?.expired) {
            setSaveError("Your previous admin session expired. Please sign in again.");
          }
        }
      } catch (err: unknown) {
        if (active) {
          setSaveError(
            extractDetailedError(err, "Could not verify admin session status.")
          );
        }
      } finally {
        if (active) setSessionChecked(true);
      }
    }

    void checkSession();

    const onUnauthorized = (event: Event) => {
      const custom = event as CustomEvent<string>;
      clearAdminCsrfToken();
      setUser(null);
      setReleases([]);
      setEditingId(null);
      setSaveStatus("");
      setSaveError(
        custom.detail || "Your admin session expired. Please sign in again."
      );
    };

    window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [fetchReleases]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setSaveError("");
    setSaveStatus("Signing in…");

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const parsed = await safeParseApiResponse<{
        authenticated?: boolean;
        username?: string;
        csrfToken?: string;
      }>(res, "Failed to sign in.");

      if (!parsed.ok || !parsed.data?.authenticated || !parsed.data?.username) {
        setSaveStatus("");
        setSaveError(parsed.errorMessage || "Invalid admin username or password.");
        return;
      }

      setAdminCsrfToken(parsed.data.csrfToken || "");
      setPassword("");
      setSaveStatus("");
      setUser(parsed.data.username);
      await fetchReleases();
    } catch (err: unknown) {
      setSaveStatus("");
      setSaveError(extractDetailedError(err, "Network error while signing in."));
    }
  }

  async function logout() {
    try {
      await adminFetch("/api/admin/logout", { method: "POST" });
    } catch {
      // Clear local client state even if network hiccups during logout
    } finally {
      clearAdminCsrfToken();
      setUser(null);
      setPassword("");
      setSaveStatus("");
      setSaveError("");
      setFetchError("");
      setEditingId(null);
      setReleases([]);
    }
  }

  // Populate form for editing an existing release
  function startEditing(release: ReleaseRecord) {
    setEditingId(release.id);
    setVersionName(release.version_name || "");
    setVersionNumber(release.version || "");
    setExternalDownloadUrl(release.download_url || release.file_path || "");
    setReleaseNotes(release.release_notes || "");
    setIsReleaseActive(release.is_active);
    setSaveStatus("");
    setSaveError("");

    window.scrollTo({ top: 150, behavior: "smooth" });
  }

  // Clear form and switch to "Add New Release" mode
  function resetForm() {
    setEditingId(null);
    setVersionName("");
    setVersionNumber("");
    setExternalDownloadUrl("");
    setReleaseNotes("");
    setIsReleaseActive(true);
    setSaveStatus("");
    setSaveError("");
  }

  // Handle Save / Update Universal External Release via protected server route
  async function handleSaveRelease(e: React.FormEvent) {
    e.preventDefault();
    setSaveStatus("");
    setSaveError("");

    const trimmedUrl = externalDownloadUrl.trim();
    const trimmedVersion = versionNumber.trim();
    const trimmedName = versionName.trim();

    if (!trimmedVersion) {
      setSaveError("Please enter a version number (e.g. 1.0.2).");
      return;
    }

    if (!trimmedUrl) {
      setSaveError("Please enter an external download URL.");
      return;
    }

    const urlValidation = validateExternalDownloadUrl(trimmedUrl);
    if (!urlValidation.isValid) {
      setSaveError(
        urlValidation.error ||
          "Invalid download URL. Please enter a valid HTTPS URL (e.g. MediaFire, Google Drive, Dropbox, or direct HTTPS link)."
      );
      return;
    }

    setIsSaving(true);
    setSaveStatus("Saving release securely…");

    try {
      const res = await adminFetch("/api/admin/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          version: trimmedVersion,
          version_name: trimmedName || null,
          download_url: trimmedUrl,
          release_notes: releaseNotes.trim() || null,
          is_active: isReleaseActive,
        }),
      });

      const parsed = await safeParseApiResponse<{ message?: string }>(
        res,
        "Failed to save release."
      );

      if (!parsed.ok) {
        setSaveError(parsed.errorMessage || "Failed to save release.");
        setSaveStatus("");
        return;
      }

      const successMessage =
        parsed.data?.message ||
        (editingId
          ? `✓ Release ${trimmedVersion} updated successfully.`
          : `✓ Release ${trimmedVersion} saved successfully.`);

      if (!editingId) {
        resetForm();
      }
      setSaveStatus(successMessage);
      await fetchReleases();
    } catch (err: unknown) {
      setSaveError(extractDetailedError(err, "Unexpected error saving release."));
      setSaveStatus("");
    } finally {
      setIsSaving(false);
    }
  }

  // Quick activate button in table
  async function handleQuickActivate(id: string) {
    setIsSaving(true);
    setSaveError("");
    setSaveStatus("Activating release…");

    try {
      const res = await adminFetch("/api/admin/release", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, is_active: true }),
      });

      const parsed = await safeParseApiResponse<{ message?: string }>(
        res,
        "Activation failed."
      );

      if (!parsed.ok) {
        setSaveError(parsed.errorMessage || "Activation failed.");
        setSaveStatus("");
        return;
      }

      setSaveStatus(
        parsed.data?.message ||
          "✓ Release activated! Website download buttons are now pointing to this URL."
      );
      await fetchReleases();
    } catch (err: unknown) {
      setSaveError(extractDetailedError(err, "Activation failed."));
      setSaveStatus("");
    } finally {
      setIsSaving(false);
    }
  }

  const activeRelease = releases.find((r) => r.is_active);
  const activeReleaseUrl =
    activeRelease?.download_url || activeRelease?.file_path || "";
  const isInputUrlValid = externalDownloadUrl.trim()
    ? isValidExternalDownloadUrl(externalDownloadUrl.trim())
    : null;

  return (
    <main className="container" style={{ padding: "50px 0", maxWidth: 840 }}>
      <Link href="/" className="muted">
        ← View website
      </Link>
      <div className="eyebrow" style={{ marginTop: 28 }}>
        Private area
      </div>
      <h1 style={{ fontSize: 42, marginBottom: 24 }}>Admin Panel</h1>

      {!sessionChecked ? (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>
            Checking admin session…
          </p>
        </div>
      ) : !user ? (
        <form className="panel" onSubmit={login}>
          <h2>Admin sign in</h2>
          <label>
            Username
            <input
              className="field"
              type="text"
              autoComplete="username"
              placeholder="Enter admin username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button className="button" type="submit">
            Sign in
          </button>
          {saveError && (
            <p style={{ color: "#dc2626", marginTop: 12, fontSize: 13 }}>
              {saveError}
            </p>
          )}
          {saveStatus && (
            <p className="muted" style={{ marginTop: 12 }}>
              {saveStatus}
            </p>
          )}
        </form>
      ) : (
        <>
          {/* Top Session Bar */}
          <div className="panel" style={{ marginBottom: 20 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <strong>Signed in as {user}</strong>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                  Official Activepad Release Manager
                </div>
              </div>
              <button
                className="button secondary"
                onClick={logout}
                type="button"
              >
                Sign out
              </button>
            </div>

            <nav className="admin-nav-pills" aria-label="Admin sections">
              <a href="#admin-continuity">Database Management</a>
              <a href="#admin-apk-releases">APK Releases</a>
              <a href="#admin-update-apk">Update APK Settings</a>
              <a href="#admin-dialogue-packs">Dialogue Packs</a>
              <a href="#admin-dialogue-descriptions">Description Editor</a>
              <a href="#admin-visitor-stats">Visitor Statistics</a>
            </nav>
          </div>

          <ContinuityPanel />

          {/* Active Release Status Card */}
          {activeRelease && (
            <div
              className="panel"
              style={{
                marginBottom: 20,
                background: "#f0fdf4",
                borderColor: "#bbf7d0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ flex: "1 1 300px" }}>
                  <span
                    style={{
                      display: "inline-block",
                      background: "#16a34a",
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: 4,
                      letterSpacing: "0.5px",
                    }}
                  >
                    ● LIVE ON WEBSITE
                  </span>
                  <h3
                    style={{
                      margin: "8px 0 4px",
                      fontSize: 20,
                      color: "#14532d",
                    }}
                  >
                    {activeRelease.version_name
                      ? `${activeRelease.version_name} (v${activeRelease.version})`
                      : `Version ${activeRelease.version}`}
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13,
                      color: "#166534",
                      wordBreak: "break-all",
                    }}
                  >
                    Download URL:{" "}
                    {isValidExternalDownloadUrl(activeReleaseUrl) ? (
                      <a
                        href={activeReleaseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          color: "#059669",
                          fontWeight: 600,
                          textDecoration: "underline",
                        }}
                      >
                        {activeReleaseUrl}
                      </a>
                    ) : (
                      <span style={{ color: "#d97706" }}>
                        {activeReleaseUrl || "(No external URL configured)"}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  style={{ fontSize: 12, padding: "8px 14px" }}
                  onClick={() => startEditing(activeRelease)}
                >
                  Edit active release
                </button>
              </div>
            </div>
          )}

          {/* SECTION: Universal External APK Download Management */}
          <section
            id="admin-apk-releases"
            className="panel"
            style={{ marginBottom: 24 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 22 }}>
                  {editingId ? "Edit Release & Link" : "APK Download Management"}
                </h2>
                <p
                  style={{ margin: "4px 0 0", fontSize: 13, color: "#64748b" }}
                >
                  Manage the official external APK download URL for all website
                  buttons (MediaFire, Google Drive, Dropbox, or any HTTPS link).
                </p>
              </div>
              {editingId ? (
                <button
                  type="button"
                  className="button secondary"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={resetForm}
                >
                  + Add New Release
                </button>
              ) : (
                <button
                  type="button"
                  className="button secondary"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={resetForm}
                >
                  Clear Form
                </button>
              )}
            </div>

            <form onSubmit={handleSaveRelease}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.2fr 0.8fr",
                  gap: 16,
                }}
              >
                <label>
                  Version Name (optional)
                  <input
                    className="field"
                    placeholder="e.g. Activepad Max Beat Edition"
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    disabled={isSaving}
                  />
                </label>

                <label>
                  Version Number
                  <input
                    className="field"
                    placeholder="e.g. 1.0.2"
                    value={versionNumber}
                    onChange={(e) => setVersionNumber(e.target.value)}
                    disabled={isSaving}
                    required
                  />
                </label>
              </div>

              <label>
                External Download URL
                <input
                  className="field"
                  type="url"
                  placeholder="https://... (e.g. MediaFire, Google Drive, Dropbox, custom host)"
                  value={externalDownloadUrl}
                  onChange={(e) => setExternalDownloadUrl(e.target.value)}
                  disabled={isSaving}
                  required
                />
              </label>

              {/* Real-time universal URL validation indicator */}
              {externalDownloadUrl.trim() && (
                <div
                  style={{
                    marginTop: -10,
                    marginBottom: 14,
                    fontSize: 12,
                    fontWeight: 600,
                    color: isInputUrlValid ? "#16a34a" : "#dc2626",
                  }}
                >
                  {isInputUrlValid
                    ? "✓ Valid HTTPS download URL"
                    : "⚠ Please enter a valid HTTPS URL (e.g. https://...)"}
                </div>
              )}

              <label>
                Release Notes (optional)
                <textarea
                  className="field"
                  rows={4}
                  placeholder="What's new in this version? Add details, patch notes, or highlights…"
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  disabled={isSaving}
                />
              </label>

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
                  checked={isReleaseActive}
                  onChange={(e) => setIsReleaseActive(e.target.checked)}
                  disabled={isSaving}
                  style={{ width: 17, height: 17, cursor: "pointer" }}
                />
                <span style={{ fontSize: 13, color: "#1e293b" }}>
                  <strong>Make this release active immediately</strong> (updates
                  all download buttons on website)
                </span>
              </label>

              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <button
                  className="button"
                  type="submit"
                  disabled={
                    isSaving ||
                    (externalDownloadUrl.trim() !== "" && isInputUrlValid === false)
                  }
                >
                  {isSaving
                    ? "Saving…"
                    : editingId
                    ? "Update Release & Link"
                    : isReleaseActive
                    ? "Save & Activate Release"
                    : "Save Release"}
                </button>

                {editingId && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={resetForm}
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {saveStatus && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "12px 16px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: 10,
                    color: "#166534",
                    fontSize: 13,
                  }}
                >
                  {saveStatus}{" "}
                  <Link
                    href="/"
                    style={{
                      color: "#15803d",
                      fontWeight: 700,
                      textDecoration: "underline",
                      marginLeft: 8,
                    }}
                  >
                    View on website →
                  </Link>
                </div>
              )}

              {saveError && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "12px 16px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    borderRadius: 10,
                    color: "#b91c1c",
                    fontSize: 13,
                  }}
                >
                  {saveError}
                </div>
              )}
            </form>

            {/* Releases History Table */}
            <div style={{ marginTop: 32 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <h3 style={{ fontSize: 17, margin: 0 }}>
                  All Releases ({releases.length})
                </h3>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="button secondary"
                    style={{ fontSize: 11, padding: "4px 10px" }}
                    onClick={resetForm}
                  >
                    + Add New
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    style={{ fontSize: 11, padding: "4px 10px" }}
                    onClick={() => fetchReleases()}
                    disabled={loadingReleases}
                  >
                    {loadingReleases ? "Refreshing…" : "↻ Refresh"}
                  </button>
                </div>
              </div>

              {fetchError && (
                <div
                  style={{
                    marginBottom: 16,
                    padding: "10px 14px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    borderRadius: 8,
                    color: "#b91c1c",
                    fontSize: 12,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span>{fetchError}</span>
                  <button
                    type="button"
                    onClick={() => fetchReleases()}
                    style={{
                      background: "none",
                      border: "none",
                      color: "#b91c1c",
                      textDecoration: "underline",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}

              {loadingReleases ? (
                <p className="muted" style={{ fontSize: 13 }}>
                  Loading releases…
                </p>
              ) : releases.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>
                  No releases found. Add your first external download URL above.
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
                        <th style={{ padding: "8px 6px" }}>Version</th>
                        <th style={{ padding: "8px 6px" }}>External Download URL</th>
                        <th style={{ padding: "8px 6px" }}>Status</th>
                        <th style={{ padding: "8px 6px", textAlign: "right" }}>
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {releases.map((rel) => {
                        const link = rel.download_url || rel.file_path;
                        const isLinkValid = isValidExternalDownloadUrl(link);
                        return (
                          <tr
                            key={rel.id}
                            style={{
                              borderBottom: "1px solid #f1f5f9",
                              background: rel.is_active
                                ? "#f8fafc"
                                : "transparent",
                            }}
                          >
                            <td style={{ padding: "10px 6px" }}>
                              <strong>{rel.version}</strong>
                              {rel.version_name && (
                                <div
                                  style={{
                                    fontSize: 11,
                                    color: "#64748b",
                                  }}
                                >
                                  {rel.version_name}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "10px 6px", maxWidth: 260 }}>
                              {isLinkValid ? (
                                <a
                                  href={link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    color: "#2563eb",
                                    textDecoration: "underline",
                                    fontSize: 12,
                                    display: "inline-block",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    maxWidth: "250px",
                                  }}
                                  title={link}
                                >
                                  {link}
                                </a>
                              ) : (
                                <span
                                  style={{
                                    color: "#94a3b8",
                                    fontSize: 12,
                                    display: "inline-block",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    maxWidth: "250px",
                                  }}
                                  title={link}
                                >
                                  {link || "(none)"}
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "10px 6px" }}>
                              {rel.is_active ? (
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
                                  ACTIVE
                                </span>
                              ) : (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "2px 8px",
                                    background: "#f1f5f9",
                                    color: "#64748b",
                                    borderRadius: 4,
                                    fontSize: 11,
                                  }}
                                >
                                  Inactive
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
                                style={{
                                  padding: "4px 10px",
                                  fontSize: 11,
                                  marginRight: 6,
                                }}
                                onClick={() => startEditing(rel)}
                              >
                                Edit
                              </button>
                              {!rel.is_active && (
                                <button
                                  type="button"
                                  className="button"
                                  style={{
                                    padding: "4px 10px",
                                    fontSize: 11,
                                    background: "#16a34a",
                                  }}
                                  onClick={() => handleQuickActivate(rel.id)}
                                  disabled={isSaving}
                                >
                                  Activate
                                </button>
                              )}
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

          <ForceUpdateManagementSection />

          <AppUpdateManagementSection />

          <DialogueManagementPanel />

          <VisitorStatsPanel />
        </>
      )}

      <p className="muted" style={{ fontSize: 12, marginTop: 24 }}>
        Only authenticated administrators can manage releases. Never share your
        account credentials or service-role keys.
      </p>
    </main>
  );
}
