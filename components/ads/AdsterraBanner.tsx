"use client";

import { useEffect, useRef, useState } from "react";
import { enqueueAdsterraBanner } from "@/lib/adsterra-queue";

export interface AdsterraBannerProps {
  /** Unique identifier for this ad container instance. */
  slotId: string;
  /** Exact Adsterra placement key from atOptions. */
  adKey: string;
  /** Exact Adsterra script URL. */
  scriptSrc: string;
  /** Intrinsic banner width in pixels. */
  width: number;
  /** Intrinsic banner height in pixels. */
  height: number;
  /** Optional media query; script only loads and displays when matched. */
  mediaQuery?: string;
  /** Visual placement layout style. */
  variant?: "inline" | "sidebar" | "rail";
  /** Descriptive label above the ad unit. */
  label?: string;
  /** Optional additional class name. */
  className?: string;
}

type AdStatus = "loading" | "loaded" | "fallback";

export default function AdsterraBanner({
  slotId,
  adKey,
  scriptSrc,
  width,
  height,
  mediaQuery,
  variant = "inline",
  label = "Advertisement",
  className = "",
}: AdsterraBannerProps) {
  const [isEligible, setIsEligible] = useState(!mediaQuery);
  const [status, setStatus] = useState<AdStatus>("loading");
  const mountRef = useRef<HTMLDivElement>(null);
  const hasInjectedRef = useRef(false);

  useEffect(() => {
    if (!mediaQuery) {
      setIsEligible(true);
      return;
    }

    const mql = window.matchMedia(mediaQuery);
    const updateEligibility = () => {
      setIsEligible(mql.matches);
    };

    updateEligibility();
    mql.addEventListener("change", updateEligibility);

    return () => {
      mql.removeEventListener("change", updateEligibility);
    };
  }, [mediaQuery]);

  useEffect(() => {
    if (!isEligible) {
      hasInjectedRef.current = false;
      setStatus("loading");
      return;
    }

    if (hasInjectedRef.current) return;

    let cancelled = false;
    let verifyTimer: number | undefined;
    const containerEl = mountRef.current;

    const observer = containerEl
      ? new MutationObserver(() => {
          if (!cancelled && containerEl.querySelector("iframe")) {
            setStatus("loaded");
          }
        })
      : null;
    if (observer && containerEl) {
      observer.observe(containerEl, { childList: true });
    }

    const timerId = window.setTimeout(() => {
      if (cancelled || !containerEl || hasInjectedRef.current) return;
      hasInjectedRef.current = true;

      void enqueueAdsterraBanner(
        () =>
          new Promise<void>((resolve) => {
            if (cancelled || !containerEl.isConnected) {
              resolve();
              return;
            }

            let settled = false;
            const finishTask = (nextStatus?: AdStatus) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(safetyTimer);
              if (window.atOptions?.key === adKey) {
                delete window.atOptions;
              }
              if (!cancelled && nextStatus) {
                setStatus(nextStatus);
              }
              resolve();
            };

            const safetyTimer = window.setTimeout(() => {
              // Avoid stalling queued banners if third-party request hangs
              finishTask(
                containerEl.querySelector("iframe") ? "loaded" : "fallback"
              );
            }, 8000);

            containerEl.innerHTML = "";

            window.atOptions = {
              key: adKey,
              format: "iframe",
              height,
              width,
              params: {},
            };

            const script = document.createElement("script");
            script.src = scriptSrc;
            script.async = true;
            script.setAttribute("data-cfasync", "false");
            script.onload = () => {
              const hasIframe = Boolean(containerEl.querySelector("iframe"));
              finishTask(hasIframe ? "loaded" : undefined);
              if (!hasIframe) {
                verifyTimer = window.setTimeout(() => {
                  if (
                    !cancelled &&
                    containerEl.isConnected &&
                    !containerEl.querySelector("iframe")
                  ) {
                    setStatus("fallback");
                  }
                }, 10000);
              }
            };
            script.onerror = () => finishTask("fallback");

            containerEl.appendChild(script);
          })
      );
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (verifyTimer) {
        window.clearTimeout(verifyTimer);
      }
      observer?.disconnect();
    };
  }, [isEligible, adKey, scriptSrc, width, height]);

  if (!isEligible) {
    return null;
  }

  // Collapse the floating ultra-wide rail cleanly when blocked or unavailable
  if (variant === "rail" && status === "fallback") {
    return null;
  }

  return (
    <aside
      aria-label={label}
      className={`ad-shell ad-shell--${variant} ${
        status === "fallback" ? "is-fallback" : ""
      } ${className}`.trim()}
      data-ad-slot={slotId}
    >
      <span className="ad-badge">{label}</span>

      {status === "fallback" ? (
        <div className="ad-fallback">
          <span>Sponsored space unavailable</span>
        </div>
      ) : (
        <div
          className={`ad-stage ${status === "loaded" ? "is-loaded" : "is-loading"}`}
          style={{
            minHeight: `${height}px`,
            width: `${width}px`,
            maxWidth: "100%",
          }}
        >
          {status === "loading" && (
            <span className="ad-loading-text" aria-hidden="true">
              Loading ad…
            </span>
          )}
          <div
            id={`ad-slot-${slotId}`}
            ref={mountRef}
            className="ad-mount"
            style={{ width: "100%", minHeight: `${height}px` }}
          />
        </div>
      )}
    </aside>
  );
}
