"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const VISITOR_ID_KEY = "activepad_vid";
const SESSION_STAMP_KEY = "activepad_visit_session";

function getOrCreateAnonymousVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,80}$/.test(existing)) {
      return existing;
    }

    const generated =
      typeof window.crypto?.randomUUID === "function"
        ? window.crypto.randomUUID().replace(/-/g, "")
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;

    window.localStorage.setItem(VISITOR_ID_KEY, generated);
    return generated;
  } catch {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
  }
}

/**
 * Privacy-friendly public page visitor ping.
 * Excludes /admin routes and avoids recounting refreshes within the same session/UTC day.
 */
export default function VisitorTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) {
      return;
    }

    const todayUtc = new Date().toISOString().slice(0, 10);

    try {
      const recordedToday = window.sessionStorage.getItem(SESSION_STAMP_KEY);
      if (recordedToday === todayUtc) {
        return;
      }
    } catch {
      // sessionStorage unavailable; server cookies still deduplicate
    }

    let cancelled = false;
    const timerId = window.setTimeout(() => {
      if (cancelled) return;

      const visitorId = getOrCreateAnonymousVisitorId();

      try {
        window.sessionStorage.setItem(SESSION_STAMP_KEY, todayUtc);
      } catch {
        // Non-blocking
      }

      void fetch("/api/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId }),
        keepalive: true,
      }).catch(() => {
        // Never disrupt user browsing if analytics call fails
      });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [pathname]);

  return null;
}
