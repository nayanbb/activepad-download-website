"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  Sparkles,
  Smartphone,
} from "lucide-react";
import { APK_SCREENSHOTS, type ApkScreenshot } from "@/lib/screenshots";

export default function ScreenshotGallery() {
  const [activeLightboxIndex, setActiveLightboxIndex] = useState<number | null>(
    null
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  // Check scroll position to enable/disable arrow buttons
  const checkScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 20);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 20);
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener("scroll", checkScroll, { passive: true });
    window.addEventListener("resize", checkScroll);
    return () => {
      el.removeEventListener("scroll", checkScroll);
      window.removeEventListener("resize", checkScroll);
    };
  }, [checkScroll]);

  const scrollByAmount = (direction: "left" | "right") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const cardWidth = el.querySelector(".screenshot-card")?.clientWidth || 380;
    const scrollOffset = direction === "left" ? -(cardWidth + 20) : cardWidth + 20;
    el.scrollBy({ left: scrollOffset, behavior: "smooth" });
  };

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (activeLightboxIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        setActiveLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + APK_SCREENSHOTS.length) % APK_SCREENSHOTS.length
        );
      } else if (e.key === "ArrowRight") {
        setActiveLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % APK_SCREENSHOTS.length
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    // Prevent body background scroll while lightbox is active
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [activeLightboxIndex]);

  const activeScreenshot: ApkScreenshot | null =
    activeLightboxIndex !== null ? APK_SCREENSHOTS[activeLightboxIndex] : null;

  return (
    <section className="music-section screenshots-section" id="screenshots">
      <div className="music-container">
        <div className="section-heading screenshots-heading">
          <div className="screenshots-kicker-wrap">
            <span className="section-kicker">
              <Smartphone size={14} style={{ display: "inline-block", verticalAlign: "middle", marginRight: 6 }} />
              AUTHENTIC IN-APP PREVIEW
            </span>
            <span className="playstore-badge">
              <Sparkles size={13} /> Play Store Inspired
            </span>
          </div>

          <h2>
            STUDIO POWER. <span>LIVE PERFORMANCE.</span>
          </h2>
          <p>
            Experience the real, high-precision interface of Activepad Max.
            Engineered for drummers, live stage shows, and sound creators.
          </p>
        </div>

        {/* Gallery Controls (Desktop navigation) */}
        <div className="screenshots-nav-controls">
          <button
            type="button"
            className="gallery-arrow-btn"
            onClick={() => scrollByAmount("left")}
            disabled={!canScrollLeft}
            aria-label="Previous screenshot"
          >
            <ChevronLeft size={22} />
          </button>
          <span className="gallery-counter-hint">
            Swipe or use arrows to view all {APK_SCREENSHOTS.length} screens
          </span>
          <button
            type="button"
            className="gallery-arrow-btn"
            onClick={() => scrollByAmount("right")}
            disabled={!canScrollRight}
            aria-label="Next screenshot"
          >
            <ChevronRight size={22} />
          </button>
        </div>

        {/* Horizontal Scrolling Ribbon */}
        <div
          className="screenshots-scroll-container"
          ref={scrollContainerRef}
          role="region"
          aria-label="Activepad Max screenshots gallery"
        >
          {APK_SCREENSHOTS.map((shot, idx) => (
            <article
              key={shot.id}
              className="screenshot-card"
              onClick={() => setActiveLightboxIndex(idx)}
              tabIndex={0}
              role="button"
              aria-label={`View enlarged ${shot.title}`}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveLightboxIndex(idx);
                }
              }}
            >
              <div className="screenshot-image-frame">
                <Image
                  src={shot.src}
                  alt={shot.alt}
                  width={shot.width}
                  height={shot.height}
                  className="screenshot-img"
                  sizes="(max-width: 640px) 85vw, (max-width: 1024px) 50vw, 420px"
                  quality={90}
                  loading={idx < 2 ? "eager" : "lazy"}
                />
                <div className="screenshot-overlay">
                  <span className="screenshot-zoom-pill">
                    <Maximize2 size={14} /> Click to enlarge
                  </span>
                </div>
              </div>

              <div className="screenshot-info">
                <div className="screenshot-badge-row">
                  <span className="screenshot-num-badge">0{idx + 1}</span>
                  <span className="screenshot-tag">HD OCTAPAD</span>
                </div>
                <h3>{shot.title}</h3>
                <p>{shot.caption}</p>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {activeScreenshot && activeLightboxIndex !== null && (
        <div
          className="screenshot-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeScreenshot.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setActiveLightboxIndex(null);
            }
          }}
        >
          <div className="lightbox-content">
            <header className="lightbox-header">
              <div className="lightbox-title-wrap">
                <span className="lightbox-index-pill">
                  Screenshot {activeLightboxIndex + 1} of {APK_SCREENSHOTS.length}
                </span>
                <h3>{activeScreenshot.title}</h3>
              </div>

              <button
                type="button"
                className="lightbox-close-btn"
                onClick={() => setActiveLightboxIndex(null)}
                aria-label="Close preview"
              >
                <X size={20} />
              </button>
            </header>

            <div className="lightbox-image-stage">
              <button
                type="button"
                className="lightbox-nav-btn lightbox-prev"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveLightboxIndex(
                    (activeLightboxIndex - 1 + APK_SCREENSHOTS.length) %
                      APK_SCREENSHOTS.length
                  );
                }}
                aria-label="Previous image"
              >
                <ChevronLeft size={28} />
              </button>

              <div className="lightbox-img-wrapper">
                <Image
                  src={activeScreenshot.src}
                  alt={activeScreenshot.alt}
                  width={activeScreenshot.width}
                  height={activeScreenshot.height}
                  className="lightbox-img"
                  quality={95}
                  priority
                />
              </div>

              <button
                type="button"
                className="lightbox-nav-btn lightbox-next"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveLightboxIndex(
                    (activeLightboxIndex + 1) % APK_SCREENSHOTS.length
                  );
                }}
                aria-label="Next image"
              >
                <ChevronRight size={28} />
              </button>
            </div>

            <footer className="lightbox-caption">
              <p>{activeScreenshot.caption}</p>
              <div className="lightbox-thumbnails">
                {APK_SCREENSHOTS.map((thumb, tIdx) => (
                  <button
                    key={thumb.id}
                    type="button"
                    className={`lightbox-thumb-btn ${
                      tIdx === activeLightboxIndex ? "active" : ""
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveLightboxIndex(tIdx);
                    }}
                    aria-label={`Jump to screenshot ${tIdx + 1}`}
                  >
                    <Image
                      src={thumb.src}
                      alt={thumb.title}
                      width={120}
                      height={54}
                      className="lightbox-thumb-img"
                    />
                  </button>
                ))}
              </div>
            </footer>
          </div>
        </div>
      )}
    </section>
  );
}
