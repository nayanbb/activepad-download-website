
"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import {
  ArrowLeft,
  Headphones,
  MessageCircle,
  Send,
  ShieldCheck,
  Music2,
  Instagram,
} from "lucide-react";
import { websiteUrl, websitePublishableKey } from "@/lib/website-project";
import {createClient} from "@supabase/supabase-js";
const supabase=createClient(websiteUrl,websitePublishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
import AdsterraBanner from "@/components/ads/AdsterraBanner";

export default function Support() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("");
    setSuccess(false);

    if (!supabase) {
      setStatus("Support is currently being configured. Please contact us through WhatsApp.");
      return;
    }

    setBusy(true);

    try {
      const { error } = await supabase
        .from("support_tickets")
        .insert({ name, email, subject, message });

      if (error) throw error;

      setSuccess(true);
      setStatus("Your support request has been submitted successfully. Keep your email available for follow-up.");

      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    } catch (error) {
      console.error("Support ticket error:", error);
      setStatus("We couldn't submit your request. Please try again or contact us through WhatsApp.");
    } finally {
      setBusy(false);
    }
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
          <span>ACTIVEPAD<span className="support-brand-dot">.</span></span>
        </Link>

        <Link href="/" className="support-back">
          <ArrowLeft size={16} />
          Back to home
        </Link>
      </nav>

      <section className="support-hero">
        <div className="support-eyebrow">
          <span className="support-live-dot" />
          ACTIVEPAD SUPPORT CENTER
        </div>

        <div className="support-icon">
          <Headphones size={34} />
        </div>

        <h1>
          Need a hand?
          <span> We&apos;re listening.</span>
        </h1>

        <p className="support-description">
          Having trouble with Activepad? Tell us what&apos;s happening.
          Our team is here to help you get back to making music.
        </p>
      </section>

      <section className="support-content">
        <div className="support-form-card">
          <div className="support-form-heading">
            <div>
              <span className="support-small-label">SEND US A MESSAGE</span>
              <h2>Contact support</h2>
              <p>Fill in the details below and submit your request.</p>
            </div>
            <div className="support-heading-icon">
              <Music2 size={25} />
            </div>
          </div>

          <form onSubmit={submit} className="support-form">
            <div className="support-input-row">
              <label>
                Your name
                <input
                  type="text"
                  placeholder="Enter your name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label>
                Email address
                <input
                  type="email"
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            </div>

            <label>
              Subject
              <input
                type="text"
                placeholder="What do you need help with?"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>

            <label>
              Describe your issue
              <textarea
                placeholder="Tell us about the problem you're facing..."
                required
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>

            <div className="support-privacy">
              <ShieldCheck size={16} />
              Please do not share passwords or sensitive information.
            </div>

            <button className="support-submit" type="submit" disabled={busy}>
              {busy ? (
                "Sending your request..."
              ) : (
                <>
                  Submit support ticket <Send size={17} />
                </>
              )}
            </button>

            {status && (
              <div
                className={`support-status ${success ? "is-success" : "is-error"}`}
                role="status"
              >
                {status}
              </div>
            )}
          </form>
        </div>

        <aside className="support-side">
          <div className="support-contact-card">
            <div className="support-contact-icon">
              <MessageCircle size={25} />
            </div>
            <span className="support-small-label">QUICK ASSISTANCE</span>
            <h3>Need help faster?</h3>
            <p>
              Contact us directly on WhatsApp for quick assistance with
              installation, downloads or app-related issues.
            </p>

            {number ? (
              <a
                href={`https://wa.me/${number}`}
                target="_blank"
                rel="noreferrer"
                className="support-whatsapp"
              >
                <MessageCircle size={18} />
                Chat on WhatsApp
              </a>
            ) : (
              <p className="support-number-note">
                WhatsApp support will be available soon.
              </p>
            )}
          </div>

          <div className="support-note-card">
            <ShieldCheck size={21} />
            <div>
              <strong>Your information matters</strong>
              <p>
                Your support details are used to help resolve your request.
                Never share your account passwords.
              </p>
            </div>
          </div>

          <AdsterraBanner
            slotId="support-sidebar-160x300"
            adKey="71311aa66ef28c888b6b285227ee92e6"
            scriptSrc="https://bellnewyork.org/22/71311aa66ef28c888b6b285227ee92e6"
            width={160}
            height={300}
            variant="sidebar"
          />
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
