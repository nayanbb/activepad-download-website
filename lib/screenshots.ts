export interface ApkScreenshot {
  id: string;
  src: string;
  alt: string;
  title: string;
  caption: string;
  width: number;
  height: number;
}

/**
 * Official Activepad Max APK Screenshots
 * To reorder or add new screenshots in the future, simply update this list.
 */
export const APK_SCREENSHOTS: ApkScreenshot[] = [
  {
    id: "main-pad-view",
    src: "/screenshots/screenshot-1-main-pad.jpg",
    alt: "Activepad Max OCTA-20X Pro Digital Percussion Pad Interface",
    title: "Digital Octapad Interface",
    caption:
      "8 high-responsiveness drum pads with real-time dialogue audio player, instant volume control, and patch status display.",
    width: 1024,
    height: 460,
  },
  {
    id: "patch-manager-view",
    src: "/screenshots/screenshot-2-patch-manager.jpg",
    alt: "Activepad Max Patch Manager with MCN, Folder, and Factory Kits",
    title: "Patch & Sound Manager",
    caption:
      "Seamless patch management with one-click MCN and ZIP import, direct folder loading, and built-in factory percussion kits.",
    width: 1024,
    height: 460,
  },
  {
    id: "pad-editor-drag-view",
    src: "/screenshots/screenshot-3-pad-editor.jpg",
    alt: "Activepad Max Drag Unlocked Pad Arrangement and Custom Assignment",
    title: "Interactive Pad Drag & Reorder",
    caption:
      "Unlock pads with a single tap to freely drag, rearrange, and customize percussion assignments to match your playing style.",
    width: 1024,
    height: 460,
  },
  {
    id: "light-theme-view",
    src: "/screenshots/screenshot-4-light-theme.jpg",
    alt: "Activepad Max Light Studio Theme Interface",
    title: "Modern Dual Themes",
    caption:
      "High-contrast light and dark interface themes engineered for optimum visibility on stage, outdoor gigs, and indoor studio setups.",
    width: 1024,
    height: 460,
  },
  {
    id: "tuning-editor-view",
    src: "/screenshots/screenshot-5-tuning-editor.jpg",
    alt: "Activepad Max Pad Tuning Editor with Pitch, Pan, Decay, and Reverb",
    title: "Deep Pad Tuning Editor",
    caption:
      "Fine-tune every pad independently with coarse pitch, fine-tune cents, stereo pan, volume, natural decay envelope, and reverb.",
    width: 1024,
    height: 460,
  },
];
