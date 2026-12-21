import type { Metadata } from "next";
import "./globals.css";
import AdsterraSocialBar from "@/components/ads/AdsterraSocialBar";
import VisitorTracker from "@/components/VisitorTracker";

export const metadata: Metadata = {
  title: "Activepad — Official APK Download",
  description: "Download the official Activepad / Octapad Android app and get the latest updates."
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return (
    <html lang="en">
      <body>
        {children}
        <VisitorTracker />
        <AdsterraSocialBar />
      </body>
    </html>
  );
}
