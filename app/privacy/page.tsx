import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ShieldCheck, Lock, HardDrive, HelpCircle, Globe } from "lucide-react";

export const metadata = {
  title: "Privacy Policy — Activepad Max",
  description: "Official Privacy Policy for Activepad Max mobile application and website.",
};

export default function Privacy() {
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

      <section className="support-hero" style={{ paddingBottom: 20 }}>
        <div className="support-eyebrow">
          <span className="support-live-dot" />
          ACTIVEPAD LEGAL & PRIVACY CENTER
        </div>

        <div className="support-icon">
          <ShieldCheck size={34} />
        </div>

        <h1>
          Privacy Policy
          <span> for Activepad Max.</span>
        </h1>
        <p className="muted" style={{ marginTop: 8, fontSize: 14 }}>
          Effective Date: November 2026 • Version 1.0
        </p>
      </section>

      <div className="container" style={{ maxWidth: 840, padding: "20px 20px 80px 20px" }}>
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 16, padding: "32px 28px", color: "#e2e8f0", lineHeight: 1.7, fontSize: 15 }}>
          
          <h2 style={{ fontSize: 20, color: "#fff", display: "flex", alignItems: "center", gap: 10, marginTop: 0 }}>
            <HardDrive size={20} color="#38bdf8" /> 1. Android Application Data Practices
          </h2>
          <p>
            The <strong>Activepad Max</strong> Android application is engineered to operate strictly as an offline musical instrument. We respect your privacy and enforce minimal data exposure by design:
          </p>
          <ul style={{ paddingLeft: 22 }}>
            <li><strong>Offline by Design:</strong> The Android app does not request or use internet permissions (<code>android.permission.INTERNET</code>) and operates 100% offline. It cannot transmit data from your device.</li>
            <li><strong>Zero Tracking & Analytics:</strong> The app contains no tracking code, telemetry SDKs, device serial loggers, or Google Advertising ID (GAID) collection.</li>
            <li><strong>No In-App Advertisements:</strong> The mobile application is completely free of banner ads, interstitial video SDKs, or in-app monetization trackers.</li>
            <li><strong>Local Storage Only:</strong> All pad layout settings, MIDI configurations, imported drum patches, and dialogue tracks are stored exclusively on your device.</li>
            <li><strong>Storage Permissions:</strong> Access to device storage is used exclusively through standard Android storage mechanisms (SAF) to load user-selected sound samples and audio patches. Your personal files never leave your device.</li>
          </ul>

          <hr style={{ borderColor: "rgba(255,255,255,0.08)", margin: "28px 0" }} />

          <h2 style={{ fontSize: 20, color: "#fff", display: "flex", alignItems: "center", gap: 10 }}>
            <Globe size={20} color="#38bdf8" /> 2. Website Data Practices
          </h2>
          <p>
            When you visit the official Activepad website (<code>https://activepad-website.vercel.app</code>) or interact with our online services:
          </p>
          <ul style={{ paddingLeft: 22 }}>
            <li><strong>Support Inquiries:</strong> If you voluntarily submit a ticket via our <Link href="/support" style={{ color: "#38bdf8", textDecoration: "underline" }}>Support Center</Link>, we store your name, email address, subject, and message solely to assist with technical support.</li>
            <li><strong>Third-Party Advertising & Cookies:</strong> We partner with third-party advertising networks (including Google AdSense, publisher ID <code>ca-pub-5013100590552297</code>) to serve web advertisements. Third-party vendors use cookies and web beacons to serve ads based on prior visits to this website or other sites. You may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer" style={{ color: "#38bdf8", textDecoration: "underline" }}>Google Ads Settings</a> or <a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer" style={{ color: "#38bdf8", textDecoration: "underline" }}>aboutads.info</a>.</li>
            <li><strong>Aggregated Download & Visitor Statistics:</strong> We record aggregate download counters and privacy-friendly page visit counters to monitor release popularity without tracking personal profiles or cross-site browsing history.</li>
            <li><strong>Server Infrastructure:</strong> The website is hosted on Vercel. Standard web server logs (including IP address, browser user-agent, and HTTP status codes) are temporarily processed for uptime monitoring, caching, and DDoS defense.</li>
          </ul>

          <hr style={{ borderColor: "rgba(255,255,255,0.08)", margin: "28px 0" }} />

          <h2 style={{ fontSize: 20, color: "#fff", display: "flex", alignItems: "center", gap: 10 }}>
            <Lock size={20} color="#38bdf8" /> 3. Data Sharing & Retention
          </h2>
          <p>
            We do <strong>not</strong> sell, rent, or trade your personal information or support records. Support inquiries are retained only for customer service follow-up and are never shared with third parties except when strictly required by applicable legal obligations.
          </p>

          <hr style={{ borderColor: "rgba(255,255,255,0.08)", margin: "28px 0" }} />

          <h2 style={{ fontSize: 20, color: "#fff", display: "flex", alignItems: "center", gap: 10 }}>
            <HelpCircle size={20} color="#38bdf8" /> 4. Your Rights & Data Deletion
          </h2>
          <p>
            You have full control over your data:
          </p>
          <ul style={{ paddingLeft: 22 }}>
            <li><strong>Android App:</strong> Clearing app storage in Android Settings or uninstalling the Activepad app immediately and permanently purges all local configurations and cache.</li>
            <li><strong>Support Inquiries:</strong> You may request the deletion of any submitted support ticket at any time by messaging us through our <Link href="/support" style={{ color: "#38bdf8", textDecoration: "underline" }}>Support Center</Link>.</li>
          </ul>

          <hr style={{ borderColor: "rgba(255,255,255,0.08)", margin: "28px 0" }} />

          <h2 style={{ fontSize: 20, color: "#fff" }}>5. Contact Us</h2>
          <p>
            For questions or requests concerning this Privacy Policy, please reach out via our official website support form at <Link href="/support" style={{ color: "#38bdf8", textDecoration: "underline" }}>https://activepad-website.vercel.app/support</Link>.
          </p>

        </div>
      </div>
    </main>
  );
}
