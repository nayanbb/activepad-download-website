"use client";

import { useState } from "react";
import { Disc3 } from "lucide-react";

interface DialogueCoverImageProps {
  src: string;
  alt: string;
}

export default function DialogueCoverImage({
  src,
  alt,
}: DialogueCoverImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="dialogue-cover-placeholder" aria-hidden="true">
        <Disc3 size={28} />
      </div>
    );
  }

  return (
    <div className="dialogue-cover-frame">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="dialogue-cover-img"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
