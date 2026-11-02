import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Activepad — Official APK Download",
  description: "Download the official Activepad / Octapad Android app and get the latest updates."
};
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}