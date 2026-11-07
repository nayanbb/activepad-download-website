"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  validateExternalDownloadUrl,
  isValidExternalDownloadUrl,
} from "@/lib/url-validator";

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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);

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

  // Restore authenticated session on page load
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        setUser(data.session.user.email || "Admin");
        fetchReleases();
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user?.email || null);
      if (session?.user) {
        fetchReleases();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function fetchReleases() {
    if (!supabase) {
      setFetchError("Supabase environment variables are missing.");
      return;
    }

    setLoadingReleases(true);
    setFetchError("");
    try {
      const { data, error } = await supabase
        .from("releases")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        let errorMsg = `Supabase error [${error.code}]: ${error.message}`;
        if (error.details) errorMsg += ` - ${error.details}`;
        if (error.hint) errorMsg += ` (${error.hint})`;
        console.error("Failed to load releases:", errorMsg);
        setFetchError(errorMsg);
      } else if (data) {
        setReleases(data as ReleaseRecord[]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Exception loading releases:", err);
      setFetchError(`Network error loading releases: ${msg}`);
    } finally {
      setLoadingReleases(false);
    }
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setSaveError("Add Supabase environment variables first.");
      return;
    }
    setSaveError("");
    setSaveStatus("Signing in…");

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setSaveStatus("");
      setSaveError(error.message);
      return;
    }

    setSaveStatus("");
    if (data.user) {
      setUser(data.user.email || "Admin");
      await fetchReleases();
    }
  }

  async function logout() {
    await supabase?.auth.signOut();
    setUser(null);
    setSaveStatus("");
    setSaveError("");
    setFetchError("");
    setEditingId(null);
    setReleases([]);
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

  // Handle Save / Update Universal External Release
  async function handleSaveRelease(e: React.FormEvent) {
    e.preventDefault();
    setSaveStatus("");
    setSaveError("");

    if (!supabase) {
      setSaveError("Supabase client is not configured.");
      return;
    }

    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      setSaveError("Session expired or unauthorized. Please sign in again.");
      return;
    }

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
    setSaveStatus("Saving release to Supabase…");

    try {
      const nowIso = new Date().toISOString();

      if (editingId) {
        // --- 1. UPDATE EXISTING RELEASE ---
        // Attempt update with all columns first
        let updateResult = await supabase
          .from("releases")
          .update({
            version: trimmedVersion,
            version_name: trimmedName || null,
            download_url: trimmedUrl,
            file_path: trimmedUrl, // keep file_path synchronized for full compatibility
            release_notes: releaseNotes.trim() || null,
            is_active: isReleaseActive,
            updated_at: nowIso,
          })
          .eq("id", editingId)
          .select()
          .single();

        // If optional columns do not exist yet (code 42703 / PGRST204), fallback smoothly
        if (
          updateResult.error &&
          (updateResult.error.code === "42703" ||
            updateResult.error.code === "PGRST204")
        ) {
          // Retry with download_url + baseline columns
          updateResult = await supabase
            .from("releases")
            .update({
              version: trimmedVersion,
              download_url: trimmedUrl,
              file_path: trimmedUrl,
              release_notes: releaseNotes.trim() || null,
              is_active: isReleaseActive,
            })
            .eq("id", editingId)
            .select()
            .single();

          // If download_url was also not in schema cache, fallback to file_path
          if (
            updateResult.error &&
            (updateResult.error.code === "42703" ||
              updateResult.error.code === "PGRST204")
          ) {
            updateResult = await supabase
              .from("releases")
              .update({
                version: trimmedVersion,
                file_path: trimmedUrl,
                release_notes: releaseNotes.trim() || null,
                is_active: isReleaseActive,
              })
              .eq("id", editingId)
              .select()
              .single();
          }
        }

        if (updateResult.error) {
          const err = updateResult.error;
          let msg = `Database error [${err.code}]: ${err.message}`;
          if (err.code === "42501") {
            msg +=
              ". RLS policy prevented update. Run the SQL migration in supabase/universal_download_migration.sql in your Supabase dashboard.";
          }
          if (err.hint) msg += ` (Hint: ${err.hint})`;
          setSaveError(msg);
          setSaveStatus("");
          return;
        }

        // If this release was set active, safely deactivate other releases
        if (isReleaseActive) {
          await supabase
            .from("releases")
            .update({ is_active: false })
            .neq("id", editingId)
            .eq("is_active", true);
        }

        setSaveStatus(
          `✓ Release ${trimmedVersion} updated successfully${
            isReleaseActive
              ? " and activated! All download buttons now use this URL."
              : "."
          }`
        );
      } else {
        // --- 2. CREATE NEW RELEASE ---
        // Attempt insert with all columns first
        let insertResult = await supabase
          .from("releases")
          .insert({
            version: trimmedVersion,
            version_name: trimmedName || null,
            download_url: trimmedUrl,
            file_path: trimmedUrl,
            release_notes: releaseNotes.trim() || null,
            is_active: isReleaseActive,
            updated_at: nowIso,
          })
          .select()
          .single();

        // Fallback if optional columns do not exist yet (code 42703 / PGRST204)
        if (
          insertResult.error &&
          (insertResult.error.code === "42703" ||
            insertResult.error.code === "PGRST204")
        ) {
          // Retry with download_url + baseline columns
          insertResult = await supabase
            .from("releases")
            .insert({
              version: trimmedVersion,
              download_url: trimmedUrl,
              file_path: trimmedUrl,
              release_notes: releaseNotes.trim() || null,
              is_active: isReleaseActive,
            })
            .select()
            .single();

          // If download_url was also not in schema cache, fallback to file_path
          if (
            insertResult.error &&
            (insertResult.error.code === "42703" ||
              insertResult.error.code === "PGRST204")
          ) {
            insertResult = await supabase
              .from("releases")
              .insert({
                version: trimmedVersion,
                file_path: trimmedUrl,
                release_notes: releaseNotes.trim() || null,
                is_active: isReleaseActive,
              })
              .select()
              .single();
          }
        }

        if (insertResult.error) {
          const err = insertResult.error;
          let msg = `Database error [${err.code}]: ${err.message}`;
          if (err.code === "42501") {
            msg +=
              ". RLS policy prevented creation. Run the SQL migration in supabase/universal_download_migration.sql in your Supabase dashboard.";
          }
          if (err.hint) msg += ` (Hint: ${err.hint})`;
          setSaveError(msg);
          setSaveStatus("");
          return;
        }

        // Deactivate all older releases only now that new release has been safely inserted
        if (isReleaseActive && insertResult.data?.id) {
          await supabase
            .from("releases")
            .update({ is_active: false })
            .neq("id", insertResult.data.id)
            .eq("is_active", true);
        }

        setSaveStatus(
          isReleaseActive
            ? `✓ Release ${trimmedVersion} saved and activated! All website download buttons now point to this URL.`
            : `✓ Release ${trimmedVersion} saved (inactive). You can activate it when ready.`
        );

        // Reset form for next entry
        resetForm();
      }

      // Revalidate website cache in background
      try {
        await fetch("/api/revalidate", { method: "POST" });
      } catch {
        // Non-blocking
      }

      // Refresh list
      await fetchReleases();
    } catch (err: unknown) {
      let msg = "An unexpected error occurred while saving.";
      if (err instanceof Error) {
        msg = err.message;
        if (err.cause) msg += ` (Cause: ${String(err.cause)})`;
      }
      setSaveError(msg);
      setSaveStatus("");
    } finally {
      setIsSaving(false);
    }
  }

  // Quick activate button in table
  async function handleQuickActivate(id: string) {
    if (!supabase) return;

    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      setSaveError("Session expired or unauthorized. Please sign in again.");
      return;
    }

    setIsSaving(true);
    setSaveError("");
    setSaveStatus("Activating release…");

    try {
      // 1. Activate selected release first (so previous release remains active if this fails)
      const { error: activateError } = await supabase
        .from("releases")
        .update({ is_active: true })
        .eq("id", id);

      if (activateError) {
        let msg = `Activation error [${activateError.code}]: ${activateError.message}`;
        if (activateError.code === "42501") {
          msg +=
            ". RLS policy prevented update. Run the SQL migration in supabase/universal_download_migration.sql in your Supabase dashboard.";
        }
        setSaveError(msg);
        setSaveStatus("");
        return;
      }

      // 2. Deactivate other releases now that target release is active
      await supabase
        .from("releases")
        .update({ is_active: false })
        .neq("id", id)
        .eq("is_active", true);

      // 3. Revalidate cache
      try {
        await fetch("/api/revalidate", { method: "POST" });
      } catch {
        // Non-blocking
      }

      setSaveStatus(
        "✓ Release activated! Website download buttons are now pointing to this URL."
      );
      await fetchReleases();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(`Activation failed: ${msg}`);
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

      {!user ? (
        <form className="panel" onSubmit={login}>
          <h2>Admin sign in</h2>
          <label>
            Email
            <input
              className="field"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              className="field"
              type="password"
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
          </div>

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
          <section className="panel" style={{ marginBottom: 24 }}>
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
        </>
      )}

      <p className="muted" style={{ fontSize: 12, marginTop: 24 }}>
        Only authenticated administrators can manage releases. Never share your
        account credentials or service-role keys.
      </p>
    </main>
  );
}
