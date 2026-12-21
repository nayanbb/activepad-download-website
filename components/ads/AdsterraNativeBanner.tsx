"use client";

import { useEffect, useRef, useState } from "react";

const NATIVE_CONTAINER_ID = "container-79f129312b885a1c6fbe171727601939";
const NATIVE_SCRIPT_SRC =
  "https://bellnewyork.org/21/79f129312b885a1c6fbe171727601939";

type NativeStatus = "loading" | "rendered" | "loaded" | "fallback";

export default function AdsterraNativeBanner() {
  const [status, setStatus] = useState<NativeStatus>("loading");
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptHostRef = useRef<HTMLDivElement>(null);
  const hasInjectedRef = useRef(false);

  useEffect(() => {
    if (hasInjectedRef.current) return;

    let cancelled = false;
    let emptyCheckTimer: number | undefined;
    const containerEl = containerRef.current;
    const scriptHostEl = scriptHostRef.current;
    if (!containerEl || !scriptHostEl) return;

    // Watch for Adsterra injecting native banner DOM nodes into the container
    const observer = new MutationObserver(() => {
      if (!cancelled && containerEl.childElementCount > 0) {
        if (emptyCheckTimer) window.clearTimeout(emptyCheckTimer);
        setStatus("rendered");
      }
    });
    observer.observe(containerEl, { childList: true });

    const timerId = window.setTimeout(() => {
      if (cancelled || hasInjectedRef.current || !scriptHostEl.isConnected) {
        return;
      }

      hasInjectedRef.current = true;
      scriptHostEl.innerHTML = "";

      const script = document.createElement("script");
      script.async = true;
      script.setAttribute("data-cfasync", "false");
      script.src = NATIVE_SCRIPT_SRC;

      script.onload = () => {
        if (cancelled) return;
        if (containerEl.childElementCount > 0) {
          setStatus("rendered");
        } else {
          setStatus("loaded");
          emptyCheckTimer = window.setTimeout(() => {
            if (!cancelled && containerEl.childElementCount === 0) {
              setStatus("fallback");
            }
          }, 10000);
        }
      };

      script.onerror = () => {
        if (!cancelled) {
          setStatus("fallback");
        }
      };

      scriptHostEl.appendChild(script);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (emptyCheckTimer) {
        window.clearTimeout(emptyCheckTimer);
      }
      observer.disconnect();
    };
  }, []);

  return (
    <aside
      aria-label="Sponsored recommendations"
      className={`ad-shell ad-shell--native ${
        status === "fallback" ? "is-fallback" : ""
      }`}
      data-ad-slot="home-native-banner"
    >
      <span className="ad-badge">Sponsored</span>

      {status === "fallback" ? (
        <div className="ad-fallback">
          <span>Sponsored recommendations unavailable</span>
        </div>
      ) : (
        <div
          className={`ad-native-stage ${
            status === "rendered" ? "is-rendered" : ""
          }`}
        >
          {(status === "loading" || status === "loaded") && (
            <span className="ad-loading-text" aria-hidden="true">
              Loading sponsored content…
            </span>
          )}
          <div ref={scriptHostRef} aria-hidden="true" />
          <div
            id={NATIVE_CONTAINER_ID}
            ref={containerRef}
            className="ad-native-container"
          />
        </div>
      )}
    </aside>
  );
}
