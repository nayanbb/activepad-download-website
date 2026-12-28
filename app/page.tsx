import { independentRelease } from "@/lib/continuity/release.mjs";
import Link from "next/link";
import Image from "next/image";
import {
  Download,
  ShieldCheck,
  Music2,
  AudioLines,
  Drum,
  Zap,
  Instagram,
  Youtube,
  ArrowUpRight,
  Radio,
  Disc3,
  Waves,
  RefreshCw,
} from "lucide-react";
import { createPublicServerSupabase } from "@/lib/supabase-public-server";
import { isValidExternalDownloadUrl } from "@/lib/url-validator";
import { getPublicAppUpdateSettings } from "@/lib/app-update-config";
import AdsterraBanner from "@/components/ads/AdsterraBanner";
import AdsterraNativeBanner from "@/components/ads/AdsterraNativeBanner";
import DialoguePacksSection from "@/components/DialoguePacksSection";
import ScreenshotGallery from "@/components/ScreenshotGallery";
import type { DialoguePack } from "@/lib/dialogue-packs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Release = {
  id?: string;
  version: string;
  version_name?: string | null;
  download_url?: string | null;
  release_notes: string | null;
  file_path: string;
  created_at: string;
  updated_at?: string | null;
  is_active: boolean;
};

// Get latest active APK release
async function getLatestRelease(): Promise<Release | null> {
  try {
    const supabase = createPublicServerSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("releases")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Supabase release error:", error.message);
      return null;
    }

    return data as Release | null;
  } catch (err) {
    console.warn("getLatestRelease fallback exception:", err);
    return null;
  }
}

// Get actual download count from Supabase
async function getTotalDownloads(): Promise<number|null> {
  try {
    const supabase = createPublicServerSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("download_stats")
      .select("total_downloads")
      .eq("id", 1)
      .single();

    if (error) {
      console.error("Download count error:", error.message);
      return null;
    }

    return Number(data.total_downloads);
  } catch (err) {
    console.warn("getTotalDownloads fallback exception:", err);
    return null;
  }
}

// Get all published, non-archived dialogue sound packs (including older versions)
async function getPublishedDialoguePacks(): Promise<{
  packs: DialoguePack[];
  error: string | null;
}> {
  try {
    const supabase = createPublicServerSupabase();
    if (!supabase) return { packs: [], error: null };

    const { data, error } = await supabase
      .from("dialogue_packs")
      .select("*")
      .eq("is_published", true)
      .eq("is_archived", false)
      .order("release_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      // Gracefully show empty state before SQL migration is run
      if (error.code === "42P01" || error.code === "PGRST205") {
        return { packs: [], error: null };
      }
      console.error("Supabase dialogue packs error:", error.message);
      return { packs: [], error: error.message };
    }

    return { packs: (data || []) as DialoguePack[], error: null };
  } catch (err) {
    console.warn("getPublishedDialoguePacks fallback exception:", err);
    return { packs: [], error: null };
  }
}

function TelegramIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="28"
      height="28"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M21.8 3.2 18.5 20c-.25 1.18-.9 1.47-1.83.92l-5.05-3.72-2.44 2.35c-.27.27-.5.5-1.02.5l.36-5.14 9.36-8.45c.41-.36-.09-.56-.63-.2L5.68 13.53.72 11.98c-1.08-.34-1.1-1.08.23-1.6L20.35 2.8c.9-.34 1.69.22 1.45.4Z" />
    </svg>
  );
}

async function withDeadline<T>(operation: Promise<T>, fallback:T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation,new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback),3000)})]);
  } catch { return fallback; }
  finally { if(timer)clearTimeout(timer); }
}

export default async function Home() {
  // Load release, download count, dialogue packs, and update settings together
  const emergency = await independentRelease();
  const [databaseRelease, totalDownloads, dialogueResult, updateSettings] = await Promise.all([
    emergency ? Promise.resolve(null) : getLatestRelease(),
    emergency ? withDeadline(getTotalDownloads(),null) : getTotalDownloads(),
    emergency ? withDeadline(getPublishedDialoguePacks(),{packs:[],error:null}) : getPublishedDialoguePacks(),
    emergency ? Promise.resolve(null) : getPublicAppUpdateSettings(),
  ]);

  const release = databaseRelease;
  // Check if latest active release has a valid external download link
  const rawUrl = (release?.download_url || release?.file_path || "").trim();
  const hasActiveDownloadLink = Boolean(emergency || (release && isValidExternalDownloadUrl(rawUrl)));
  // Download APK button always routes through /api/download to preserve download tracking and counter
  const downloadUrl = "/api/download";

  // Check if admin has enabled the separate Update APK button
  const isUpdateEnabled = Boolean(emergency || (updateSettings?.update_enabled ?? updateSettings?.is_enabled));
  const updateTargetUrl = (emergency?.downloadUrl || updateSettings?.update_download_url || updateSettings?.update_url || "").trim();
  const hasValidUpdateUrl = isValidExternalDownloadUrl(updateTargetUrl);
  const updateDownloadUrl =
    isUpdateEnabled && hasValidUpdateUrl
      ? "/api/update-download"
      : null;

  return (
    <main className="music-site">
      <header className="music-header">
        <div className="music-container header-inner">
          <Link href="/" className="music-brand">
            <Image
              src="/activepad-logo.png"
              alt="Activepad Max"
              width={58}
              height={58}
              className="brand-image"
              priority
            />
            <span>
              <strong>ACTIVEPAD</strong>
              <small>MAX · FEEL THE BEAT</small>
            </span>
          </Link>

          <nav className="music-nav">
            <Link href="#features">Features</Link>
            <Link href="#screenshots">Screenshots</Link>
            <Link href="#updates">Downloads</Link>
            <Link href="#dialogues">Dialogues</Link>
            <Link href="#genres">Music</Link>
            <Link href="#social">Community</Link>
            <Link href="/support">Support</Link>
          </nav>

          <a
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="header-download"
          >
            <Download size={17} /> Get the app
          </a>
        </div>
      </header>

      <section className="music-hero">
        <div className="hero-glow hero-glow-one" />

        <div className="music-container hero-layout">
          <div className="hero-content">
            <div className="hero-label">
              <span className="live-dot" />
              OFFICIAL ACTIVEPAD EXPERIENCE
            </div>

            <h1>
              FEEL THE
              <br />
              <span>BEAT.</span>
              <br />
              CREATE THE VIBE.
            </h1>

            <p className="hero-description">
              Bring your rhythm to life. Explore digital percussion
              with Activepad Max, built for drummers, performers
              and music lovers.
            </p>

            <div className="hero-actions">
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-download"
              >
                <Download size={20} /> Download APK
                <ArrowUpRight size={18} />
              </a>

              {updateDownloadUrl && (
                <a
                  href={updateDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="update-download-btn"
                >
                  <RefreshCw size={18} /> {updateSettings?.button_text || "Update APK"}
                  <ArrowUpRight size={17} />
                </a>
              )}

              <Link href="#features" className="secondary-action">
                Explore Activepad <ArrowUpRight size={17} />
              </Link>
            </div>

            <div className="hero-trust">
              <span>
                <ShieldCheck size={16} /> Official download
              </span>
              <span>
                <AudioLines size={16} /> Made for rhythm
              </span>
            </div>
          </div>

          <div className="hero-art">
            <div className="art-ring" />

            <div className="hero-logo-frame">
              <Image
                src="/activepad-logo.png"
                alt="Activepad Max logo"
                width={700}
                height={700}
                className="hero-logo"
                priority
              />
            </div>

            <span className="floating-note note-one">♫</span>
            <span className="floating-note note-two">♪</span>
          </div>
        </div>

        <div className="hero-bottom-line">
          RHYTHM <span>•</span> ENERGY <span>•</span> PERFORMANCE <span>•</span> ACTIVEPAD MAX
        </div>
      </section>

      {/* WEBSITE STATISTICS */}
      <section className="music-container stats-strip">
        <div>
          <strong>8</strong>
          <span>Drum pads</span>
        </div>

        <div>
          <strong>∞</strong>
          <span>Creative rhythm</span>
        </div>

        <div>
          <strong>{totalDownloads?.toLocaleString("en-IN") ?? "—"}</strong>
          <span>Total APK Downloads</span>
        </div>

        <div>
          <strong>MAX</strong>
          <span>Maximum energy</span>
        </div>
      </section>

      <div className="music-container ad-band ad-band--top">
        <AdsterraBanner
          slotId="home-banner-468x60"
          adKey="46046e9abeb67a33bd0ea5b79ac14d25"
          scriptSrc="https://bellnewyork.org/22/46046e9abeb67a33bd0ea5b79ac14d25"
          width={468}
          height={60}
          mediaQuery="(min-width: 560px)"
        />
      </div>

      <section className="music-section" id="features">
        <div className="music-container">
          <div className="section-heading">
            <span className="section-kicker">BUILT FOR THE BEAT</span>
            <h2>
              YOUR RHYTHM. <span>YOUR STAGE.</span>
            </h2>
            <p>
              Everything starts with a beat. Make every performance your own.
            </p>
          </div>

          <div className="feature-grid">
            <article className="feature-card">
              <div className="feature-icon">
                <Drum size={29} />
              </div>
              <span className="feature-number">01 / PERCUSSION</span>
              <h3>Digital Octapad</h3>
              <p>
                Experience a dedicated percussion setup designed for
                expressive drum-pad performance.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-icon">
                <AudioLines size={29} />
              </div>
              <span className="feature-number">02 / SOUND</span>
              <h3>Your Sound. Your Style.</h3>
              <p>
                Explore different sounds and percussion styles to build
                your own musical identity.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-icon">
                <Zap size={29} />
              </div>
              <span className="feature-number">03 / PERFORMANCE</span>
              <h3>Made to Perform</h3>
              <p>
                A focused mobile experience for practice, creativity
                and live performance.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ACTIVEPAD MAX APK SCREENSHOTS GALLERY */}
      <ScreenshotGallery />

      <section className="updates-section" id="updates">
        <div className="music-container download-panel">
          <div className="download-copy">
            <span className="section-kicker">GET THE EXPERIENCE</span>

            <h2>
              READY TO
              <br />
              <span>MAKE SOME NOISE?</span>
            </h2>

            <p>
              Download the official Activepad Android application
              and start creating your rhythm.
            </p>

            <div className="download-buttons-group">
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-download"
              >
                <Download size={20} /> Download APK
              </a>

              {updateDownloadUrl && (
                <a
                  href={updateDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="update-download-btn"
                >
                  <RefreshCw size={18} /> {updateSettings?.button_text || "Update APK"}
                </a>
              )}
            </div>

            <small>
              Only install APK files from this official website.
            </small>
          </div>

          <div className="release-card">
            <div className="release-card-top">
              <span className="release-icon">
                <Disc3 size={27} />
              </span>

              <span className="release-status">
                <span className="live-dot" />
                {emergency || release ? "LATEST RELEASE" : "RELEASE INFORMATION"}
              </span>
            </div>

            <span className="release-label">ACTIVEPAD ANDROID</span>

            <h3>
              {emergency ? emergency.releaseName : release
                ? release.version_name
                  ? `${release.version_name} (v${release.version})`
                  : `Version ${release.version}`
                : "Coming soon"}
            </h3>

            <p>
              {emergency ? "Download the verified Activepad Max update." : release?.release_notes ||
                "The latest app version and release notes will appear here."}
            </p>

            <div className="release-divider" />

            <div className="release-date">
              <span>Release date</span>
              <strong>
                {release
                  ? new Date(release.updated_at || release.created_at).toLocaleDateString()
                  : emergency ? "Available now" : "Stay tuned"}
              </strong>
            </div>

            {downloadUrl && (
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="release-download"
              >
                Download latest version <ArrowUpRight size={17} />
              </a>
            )}
          </div>
        </div>

        <div className="music-container ad-band ad-band--download">
          <AdsterraBanner
            slotId="home-banner-300x250"
            adKey="94efcf56792c88362f482bfe020aed6d"
            scriptSrc="https://bellnewyork.org/22/94efcf56792c88362f482bfe020aed6d"
            width={300}
            height={250}
          />
        </div>
      </section>

      <DialoguePacksSection
        packs={dialogueResult.packs}
        loadError={dialogueResult.error}
      />

      <section className="music-section" id="genres">
        <div className="music-container">
          <div className="section-heading">
            <span className="section-kicker">ONE APP. MANY VIBES.</span>
            <h2>
              FIND YOUR <span>RHYTHM.</span>
            </h2>
            <p>
              From traditional percussion to modern electronic beats.
            </p>
          </div>

          <div className="genre-grid">
            <div className="genre-card genre-one">
              <Drum size={27} />
              <h3>Indian Percussion</h3>
              <span>TRADITIONAL RHYTHMS</span>
            </div>

            <div className="genre-card genre-two">
              <Music2 size={27} />
              <h3>Bollywood Beats</h3>
              <span>FILM & FUSION</span>
            </div>

            <div className="genre-card genre-three">
              <Radio size={27} />
              <h3>Electronic</h3>
              <span>MODERN ENERGY</span>
            </div>

            <div className="genre-card genre-four">
              <Waves size={27} />
              <h3>Live Performance</h3>
              <span>FEEL THE STAGE</span>
            </div>
          </div>
        </div>
      </section>

      <div className="music-container ad-band ad-band--content">
        <AdsterraNativeBanner />
      </div>

      <section className="community-section" id="social">
        <div className="music-container">
          <div className="section-heading">
            <span className="section-kicker">JOIN THE COMMUNITY</span>
            <h2>
              STAY IN THE <span>RHYTHM.</span>
            </h2>
            <p>
              Follow Activepad Max for updates, announcements,
              videos and new releases.
            </p>
          </div>

          <div className="social-grid">
            <a
              href="https://www.instagram.com/activepad_max/"
              target="_blank"
              rel="noopener noreferrer"
              className="social-card social-instagram"
            >
              <Instagram size={30} />
              <h3>Instagram</h3>
              <p>@activepad_max</p>
              <span>
                Follow us <ArrowUpRight size={16} />
              </span>
            </a>

            <a
              href="https://t.me/ACTIVEPAD_MAX_OFFICIAL"
              target="_blank"
              rel="noopener noreferrer"
              className="social-card social-telegram"
            >
              <TelegramIcon />
              <h3>Telegram</h3>
              <p>ACTIVEPAD MAX OFFICIAL</p>
              <span>
                Join channel <ArrowUpRight size={16} />
              </span>
            </a>

            <a
              href="https://youtube.com/@activepad_max?si=q1r4X1sbrPBFX70i"
              target="_blank"
              rel="noopener noreferrer"
              className="social-card social-youtube"
            >
              <Youtube size={30} />
              <h3>YouTube</h3>
              <p>@activepad_max</p>
              <span>
                Subscribe <ArrowUpRight size={16} />
              </span>
            </a>
          </div>
        </div>
      </section>

      <footer className="music-footer">
        <div className="music-container">
          <div className="footer-main">
            <Link href="/" className="music-brand footer-brand">
              <Image
                src="/activepad-logo.png"
                alt="Activepad Max"
                width={58}
                height={58}
                className="brand-image"
              />

              <span>
                <strong>ACTIVEPAD</strong>
                <small>MAX · FEEL THE BEAT</small>
              </span>
            </Link>

            <p>
              Made for rhythm lovers.
              <br />
              Feel the beat. Create the vibe.
            </p>

            <div className="footer-links">
              <Link href="#features">Features</Link>
              <Link href="#updates">Downloads</Link>
              <Link href="#dialogues">Dialogues</Link>
              <Link href="#social">Community</Link>
              <Link href="/support">Support</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/admin">Admin</Link>
            </div>
          </div>

          <div className="footer-bottom">
            <span>
              © {new Date().getFullYear()} Activepad Max. All rights reserved.
            </span>

            <span>
              DESIGNED FOR THE LOVE OF MUSIC <Music2 size={15} />
            </span>
          </div>
        </div>
      </footer>

      <AdsterraBanner
        slotId="home-rail-160x600"
        adKey="900d4b3ed38bac502edd0845cd86d914"
        scriptSrc="https://bellnewyork.org/22/900d4b3ed38bac502edd0845cd86d914"
        width={160}
        height={600}
        mediaQuery="(min-width: 1560px) and (min-height: 760px)"
        variant="rail"
      />
    </main>
  );
}
