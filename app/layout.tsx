import type { Metadata, Viewport } from "next";
import { Hind } from "next/font/google";
import "./globals.css";

const hind = Hind({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--hind" });

export const metadata: Metadata = {
  title: "Pearls by Mangatrai catalogue",
  description: "Catalogue, stock and tags for Pearls by Mangatrai",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Pearls" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={hind.variable}><body>{children}</body></html>;
}
