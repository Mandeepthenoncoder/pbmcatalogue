import type { Metadata, Viewport } from "next";
import { Hind, Hind_Guntur } from "next/font/google";
import "./globals.css";

const latin = Hind({ subsets: ["latin", "devanagari"], weight: ["400", "500", "600"], variable: "--hind" });
const telugu = Hind_Guntur({ subsets: ["telugu"], weight: ["400", "500", "600"], variable: "--hind-te" });

export const metadata: Metadata = {
  title: "Pearls by Mangatraya catalogue",
  description: "Catalogue, stock and tags for Pearls by Mangatraya",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Pearls" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${latin.variable} ${telugu.variable}`}><body>{children}</body></html>;
}
