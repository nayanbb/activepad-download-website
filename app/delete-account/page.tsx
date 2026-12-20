"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

type Step = "email" | "otp" | "confirm" | "deleted";

export default function DeleteAccountPage() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [confirmedPermanent, setConfirmedPermanent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [infoMessage, setInfoMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSendCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage("");
    setInfoMessage("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage("Please enter a valid registered email address.");
      return;
    }

    if (!supabase) {
      setErrorMessage(
        "Account deletion service is currently unavailable. Please try again later or contact Support."
      );
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: false,
        },
      });

      if (error) {
        const msg = (error.message || "").toLowerCase();
        // Avoid revealing whether an email is registered when OTP signup is disallowed
        if (
          msg.includes("signups not allowed") ||
          msg.includes("user not found") ||
          msg.includes("not found")
        ) {
          setEmail(cleanEmail);
          setStep("otp");
          setInfoMessage(
            "If an account is registered with that email address, an 8-digit verification code has been sent. Please check your inbox and spam folder."
          );
          return;
        }

        if (msg.includes("rate") || error.status === 429) {
          setErrorMessage(
            "Too many verification attempts. Please wait a minute before requesting another code."
          );
          return;
        }

        setErrorMessage(
          "We could not send a verification code right now. Please check your connection and try again."
        );
        return;
      }

      setEmail(cleanEmail);
      setStep("otp");
      setInfoMessage(
        "If an account is registered with that email address, an 8-digit verification code has been sent. Please check your inbox and spam folder."
      );
    } catch {
      setErrorMessage(
        "Network error while requesting verification code. Please check your internet connection and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage("");
    setInfoMessage("");

    const cleanCode = otpCode.trim().replace(/\s+/g, "");
    if (!/^\d{8}$/.test(cleanCode)) {
      setErrorMessage("Please enter the 8-digit verification code from your email.");
      return;
    }

    if (!supabase) {
      setErrorMessage(
        "Account deletion service is currently unavailable. Please try again later."
      );
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: cleanCode,
        type: "email",
      });

      if (error || !data?.session?.access_token) {
        const msg = (error?.message || "").toLowerCase();
        if (msg.includes("expired")) {
          setErrorMessage(
            "That verification code has expired. Please request a new code."
          );
        } else if (msg.includes("invalid") || msg.includes("token")) {
          setErrorMessage(
            "Invalid verification code. Please check the 8-digit code in your email and try again."
          );
        } else {
          setErrorMessage(
            "Verification failed. Please check your code or request a new one."
          );
        }
        return;
      }

      setAccessToken(data.session.access_token);
      setConfirmedPermanent(false);
      setStep("confirm");
      setInfoMessage(
        "Email verified. Review the warning below and confirm to permanently delete your account."
      );
    } catch {
      setErrorMessage(
        "Network error while verifying your code. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeletion() {
    setErrorMessage("");
    setInfoMessage("");

    if (!confirmedPermanent) {
      setErrorMessage(
        "Please check the confirmation box before deleting your account."
      );
      return;
    }

    if (!accessToken) {
      setErrorMessage(
        "Your verification session is missing or expired. Please verify your email again."
      );
      setStep("email");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      });

      let payload: { success?: boolean; message?: string; error?: string } = {};
      try {
        payload = (await res.json()) as typeof payload;
      } catch {
        payload = {};
      }

      if (!res.ok || !payload.success) {
        if (res.status === 401) {
          setAccessToken(null);
          setStep("otp");
        }
        setErrorMessage(
          payload.error ||
            "Account deletion could not be completed. Your account has not been confirmed deleted. Please try again."
        );
        return;
      }

      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch {
          // Non-fatal: server-side account is already deleted
        }
      }

      setAccessToken(null);
      setOtpCode("");
      setConfirmedPermanent(false);
      setStep("deleted");
      setInfoMessage(
        payload.message ||
          "Your Activepad Max account and associated personal data have been permanently deleted."
      );
    } catch {
      setErrorMessage(
        "Network error while contacting the deletion service. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  function handleResetToEmail() {
    setStep("email");
    setOtpCode("");
    setAccessToken(null);
    setConfirmedPermanent(false);
    setErrorMessage("");
    setInfoMessage("");
  }

  return (
    <main className="support-page">
      <div className="support-glow support-glow-one" />
      <div className="support-glow support-glow-two" />

      <nav className="support-nav">
        <Link href="/" className="support-brand">
          <Image
            src="/activepad-logo.png"
            alt="Activepad logo"
            width={48}
            height={48}
            className="support-logo"
          />
          <span>
            ACTIVEPAD<span className="support-brand-dot">.</span>
          </span>
        </Link>

        <Link href="/" className="support-back">
          <ArrowLeft size={16} />
          Back to home
        </Link>
      </nav>

      <section className="support-hero">
        <div className="support-eyebrow">
          <span className="support-live-dot" />
          ACTIVEPAD ACCOUNT PRIVACY
        </div>

        <div className="support-icon">
          <Trash2 size={32} />
        </div>

        <h1>
          Delete your
          <span> Activepad Max account.</span>
        </h1>

        <p className="support-description">
          Permanently delete your Activepad Max account and associated personal
          data without opening the Android app. Verification requires access to
          your registered email address—no password is needed.
        </p>
      </section>

      <section className="support-content">
        <div className="support-form-card">
          <div className="support-form-heading">
            <div>
              <span className="support-small-label">
                {step === "email" && "STEP 1 OF 3 · EMAIL VERIFICATION"}
                {step === "otp" && "STEP 2 OF 3 · ENTER 8-DIGIT CODE"}
                {step === "confirm" && "STEP 3 OF 3 · FINAL CONFIRMATION"}
                {step === "deleted" && "ACCOUNT DELETED"}
              </span>
              <h2>
                {step === "email" && "Verify your registered email"}
                {step === "otp" && "Enter verification code"}
                {step === "confirm" && "Confirm permanent deletion"}
                {step === "deleted" && "Deletion complete"}
              </h2>
              <p>
                {step === "email" &&
                  "Enter the email address registered with your Activepad Max account."}
                {step === "otp" &&
                  `Enter the 8-digit code sent to ${email}.`}
                {step === "confirm" &&
                  "This action permanently deletes your Activepad Max account and cannot be undone."}
                {step === "deleted" &&
                  "Your Activepad Max account has been permanently removed."}
              </p>
            </div>
            <div className="support-heading-icon">
              {step === "deleted" ? (
                <CheckCircle2 size={25} />
              ) : (
                <ShieldAlert size={25} />
              )}
            </div>
          </div>

          {step === "email" && (
            <form onSubmit={handleSendCode} className="support-form">
              <label>
                Registered email address
                <input
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                />
              </label>

              <div className="support-privacy">
                <ShieldCheck size={16} />
                We will never ask for your password. You only need access to your
                registered email inbox.
              </div>

              <button className="support-submit" type="submit" disabled={busy}>
                {busy ? (
                  "Sending verification code..."
                ) : (
                  <>
                    Send verification code <Mail size={17} />
                  </>
                )}
              </button>
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={handleVerifyCode} className="support-form">
              <label>
                8-digit verification code
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{8}"
                  maxLength={8}
                  placeholder="12345678"
                  autoComplete="one-time-code"
                  required
                  value={otpCode}
                  onChange={(e) =>
                    setOtpCode(e.target.value.replace(/[^\d]/g, "").slice(0, 8))
                  }
                  disabled={busy}
                />
              </label>

              <button className="support-submit" type="submit" disabled={busy}>
                {busy ? (
                  "Verifying code..."
                ) : (
                  <>
                    Verify code <KeyRound size={17} />
                  </>
                )}
              </button>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  marginTop: 4,
                  fontSize: 13,
                }}
              >
                <button
                  type="button"
                  onClick={handleResetToEmail}
                  disabled={busy}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#94a3b8",
                    cursor: "pointer",
                    padding: 0,
                    textDecoration: "underline",
                  }}
                >
                  Use a different email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage("");
                    setInfoMessage("");
                    if (!supabase) return;
                    setBusy(true);
                    void supabase.auth
                      .signInWithOtp({
                        email: email.trim().toLowerCase(),
                        options: { shouldCreateUser: false },
                      })
                      .then(({ error }) => {
                        if (
                          error &&
                          (error.status === 429 ||
                            error.message.toLowerCase().includes("rate"))
                        ) {
                          setErrorMessage(
                            "Please wait a minute before requesting another code."
                          );
                        } else {
                          setInfoMessage(
                            "If an account is registered with that email, a new 8-digit code has been sent."
                          );
                        }
                      })
                      .catch(() => {
                        setErrorMessage(
                          "Network error while resending code. Please try again."
                        );
                      })
                      .finally(() => setBusy(false));
                  }}
                  disabled={busy}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#38bdf8",
                    cursor: "pointer",
                    padding: 0,
                    textDecoration: "underline",
                  }}
                >
                  Resend verification code
                </button>
              </div>
            </form>
          )}

          {step === "confirm" && (
            <div className="support-form">
              <div
                role="alertdialog"
                aria-labelledby="confirm-delete-title"
                style={{
                  background: "rgba(244, 63, 94, 0.08)",
                  border: "1px solid rgba(244, 63, 94, 0.35)",
                  borderRadius: 12,
                  padding: "18px 20px",
                }}
              >
                <div
                  id="confirm-delete-title"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: "#fda4af",
                    fontWeight: 700,
                    fontSize: 15,
                    marginBottom: 8,
                  }}
                >
                  <AlertTriangle size={18} />
                  Permanent Account Deletion Warning
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13.5,
                    color: "#e2e8f0",
                    lineHeight: 1.6,
                  }}
                >
                  Verified account: <strong>{email}</strong>. Confirming below
                  will permanently delete your Activepad Max account login,
                  profile details, and associated personal data. This cannot be
                  undone.
                </p>
              </div>

              <label
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  cursor: "pointer",
                  fontSize: 13.5,
                  color: "#e2e8f0",
                }}
              >
                <input
                  type="checkbox"
                  checked={confirmedPermanent}
                  onChange={(e) => setConfirmedPermanent(e.target.checked)}
                  disabled={busy}
                  style={{
                    width: 18,
                    height: 18,
                    marginTop: 2,
                    accentColor: "#e11d48",
                    flexShrink: 0,
                  }}
                />
                <span>
                  I understand that deleting my Activepad Max account is
                  permanent and cannot be undone.
                </span>
              </label>

              <button
                type="button"
                className="support-submit"
                disabled={busy || !confirmedPermanent}
                onClick={() => void handleConfirmDeletion()}
                style={{
                  background: "linear-gradient(110deg, #be123c, #e11d48)",
                }}
              >
                {busy ? (
                  "Deleting your account..."
                ) : (
                  <>
                    Permanently Delete My Account <Trash2 size={17} />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleResetToEmail}
                disabled={busy}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: 13,
                  textDecoration: "underline",
                  alignSelf: "flex-start",
                  padding: 0,
                }}
              >
                Cancel and return
              </button>
            </div>
          )}

          {step === "deleted" && (
            <div className="support-form">
              <div className="support-status is-success" role="status">
                {infoMessage}
              </div>
              <p style={{ fontSize: 14, color: "#cbd5e1", lineHeight: 1.6 }}>
                Your Activepad Max sign-in session has been cleared. If you have
                the Android app installed, local patches and device settings on
                your phone remain untouched unless you clear app data or
                uninstall the app.
              </p>
              <Link
                href="/"
                className="support-submit"
                style={{ textDecoration: "none" }}
              >
                <ArrowLeft size={17} /> Return to homepage
              </Link>
            </div>
          )}

          {infoMessage && step !== "deleted" && (
            <div className="support-status is-success" role="status">
              {infoMessage}
            </div>
          )}

          {errorMessage && (
            <div className="support-status is-error" role="alert">
              {errorMessage}
            </div>
          )}
        </div>

        <aside className="support-side">
          <div className="support-contact-card">
            <div className="support-contact-icon">
              <ShieldCheck size={25} />
            </div>
            <span className="support-small-label">DATA DELETION SCOPE</span>
            <h3>What gets deleted?</h3>
            <p style={{ marginBottom: 10 }}>
              <strong>Permanently deleted:</strong> Your Activepad Max login
              account, user profile (name, email, avatar), and associated
              personal account data.
            </p>
            <p style={{ marginBottom: 10 }}>
              <strong>Legitimate retention:</strong> Where required by tax,
              accounting, or fraud-prevention laws, minimal payment and audit
              records may be retained with personal identifiers removed where
              appropriate.
            </p>
            <p style={{ marginBottom: 0 }}>
              <strong>On your device:</strong> Local Android patches, audio
              samples, and offline app settings stay on your device unless you
              uninstall the app.
            </p>
          </div>

          <div className="support-note-card">
            <Mail size={21} />
            <div>
              <strong>Lost access to your email?</strong>
              <p>
                If you cannot access your registered email inbox, please reach
                out via our{" "}
                <Link
                  href="/support"
                  style={{ color: "#38bdf8", textDecoration: "underline" }}
                >
                  Support Center
                </Link>{" "}
                or review our{" "}
                <Link
                  href="/privacy"
                  style={{ color: "#38bdf8", textDecoration: "underline" }}
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </div>
        </aside>
      </section>

      <footer className="support-footer">
        <Link href="/" className="support-footer-brand">
          ACTIVEPAD<span>.</span>
        </Link>
        <p>Made for the love of rhythm.</p>
        <Link href="/" className="support-footer-link">
          Visit homepage <ArrowLeft size={14} />
        </Link>
      </footer>
    </main>
  );
}
