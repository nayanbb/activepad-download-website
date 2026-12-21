"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const SOCIAL_BAR_SRC =
  "https://bellnewyork.org/14/834a40881270bcbdb3ffa69683b1fabc";

export default function AdsterraSocialBar() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;

    // Never display advertisements inside the protected admin panel
    if (pathname.startsWith("/admin")) {
      if (window.__activepadSocialBarLoaded) {
        window.__activepadSocialBarLoaded = false;
        window.location.reload();
      }
      return;
    }

    // Prevent duplicate execution across React re-renders and client route changes
    if (
      window.__activepadSocialBarLoaded ||
      document.querySelector(`script[src="${SOCIAL_BAR_SRC}"]`)
    ) {
      return;
    }

    let cancelled = false;
    const timerId = window.setTimeout(() => {
      if (
        cancelled ||
        window.__activepadSocialBarLoaded ||
        document.querySelector(`script[src="${SOCIAL_BAR_SRC}"]`)
      ) {
        return;
      }

      window.__activepadSocialBarLoaded = true;

      const script = document.createElement("script");
      script.src = SOCIAL_BAR_SRC;
      script.async = true;
      script.setAttribute("data-cfasync", "false");
      script.setAttribute("data-adsterra-unit", "social-bar");
      script.onerror = () => {
        // Gracefully tolerate ad blockers or offline failures
      };

      document.body.appendChild(script);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [pathname]);

  return null;
}
