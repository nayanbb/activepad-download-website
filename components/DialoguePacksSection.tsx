import {
  Download,
  FileArchive,
  Calendar,
  HardDrive,
  AlertCircle,
  Disc3,
} from "lucide-react";
import {
  type DialoguePack,
  formatBytes,
  formatUtcDate,
} from "@/lib/dialogue-packs";
import { isValidExternalDownloadUrl } from "@/lib/url-validator";
import DialogueCoverImage from "@/components/DialogueCoverImage";

interface DialoguePacksSectionProps {
  packs: DialoguePack[];
  loadError?: string | null;
}

export default function DialoguePacksSection({
  packs,
  loadError,
}: DialoguePacksSectionProps) {
  return (
    <section className="dialogues-section" id="dialogues">
      <div className="music-container">
        <div className="section-heading">
          <span className="section-kicker">ADDITIONAL SOUND PACKS</span>
          <h2>
            DIALOGUE <span>SOUNDS</span>
          </h2>
          <p>
            Download official dialogue sound packs and sample collections for
            Activepad Max. Both newest releases and earlier packs remain
            available anytime.
          </p>
        </div>

        {loadError ? (
          <div className="dialogue-empty-card" role="status">
            <AlertCircle size={26} />
            <h3>Dialogue Packs Temporarily Unavailable</h3>
            <p>
              We are updating the sound library. Please check back shortly or
              contact support if this persists.
            </p>
          </div>
        ) : packs.length === 0 ? (
          <div className="dialogue-empty-card">
            <FileArchive size={28} />
            <h3>No Dialogue Packs Published Yet</h3>
            <p>
              New Marathi, Bollywood, and live performance dialogue packs will
              appear here as soon as they are published.
            </p>
          </div>
        ) : (
          <div className="dialogue-grid">
            {packs.map((pack) => {
              const hasValidUrl = isValidExternalDownloadUrl(pack.download_url);
              const sizeLabel = formatBytes(pack.file_size);
              const coverValid =
                pack.cover_image_url &&
                isValidExternalDownloadUrl(pack.cover_image_url);

              return (
                <article className="dialogue-card" key={pack.id}>
                  <div className="dialogue-card-media">
                    {coverValid && pack.cover_image_url ? (
                      <DialogueCoverImage
                        src={pack.cover_image_url}
                        alt={pack.title}
                      />
                    ) : (
                      <div
                        className="dialogue-cover-placeholder"
                        aria-hidden="true"
                      >
                        <Disc3 size={28} />
                      </div>
                    )}

                    <div className="dialogue-badges">
                      <span className="dialogue-version-badge">
                        Version: {pack.version}
                      </span>
                      {sizeLabel && (
                        <span className="dialogue-meta-badge">
                          <HardDrive size={12} /> {sizeLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="dialogue-card-body">
                    <h3>{pack.title}</h3>
                    <p className="dialogue-short-desc">
                      {pack.short_description}
                    </p>

                    {pack.detailed_description && (
                      <details className="dialogue-details">
                        <summary>Pack details</summary>
                        <p>{pack.detailed_description}</p>
                      </details>
                    )}
                  </div>

                  <div className="dialogue-card-footer">
                    <div className="dialogue-release-meta">
                      <span>
                        <Calendar size={13} /> {formatUtcDate(pack.release_date)}
                      </span>
                      <span>
                        {pack.download_type === "uploaded_zip"
                          ? "ZIP Archive"
                          : "External Mirror"}
                      </span>
                    </div>

                    {hasValidUrl ? (
                      <a
                        href={`/api/dialogues/${pack.id}/download`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="dialogue-download-btn"
                      >
                        <Download size={16} /> DOWNLOAD ZIP
                      </a>
                    ) : (
                      <span
                        className="dialogue-download-unavailable"
                        role="status"
                      >
                        <AlertCircle size={15} /> Download link unavailable
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
