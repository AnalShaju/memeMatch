import type { Metadata, Viewport } from "next";
import { Archivo_Black, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { ResultProvider } from "@/components/ResultProvider";
import { SITE_URL } from "@/lib/site";

const archivoBlack = Archivo_Black({
  variable: "--font-archivo-black",
  subsets: ["latin"],
  weight: "400",
  display: "swap", // show text in a fallback font right away, swap when the font arrives
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "700"], // exactly the weights used: regular text, font-medium and bold
  display: "swap",
});

/** device-width + viewport-fit=cover, so env(safe-area-inset-*) works around notches and home bars. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const TITLE = "MemeMatch";
const DESCRIPTION = "Upload a selfie and find the meme that looks like you. Free, no signup, and your photo never leaves your browser.";

export const metadata: Metadata = {
  // Absolute address for the share image. Left out (with a build warning) when NEXT_PUBLIC_SITE_URL is not set.
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: TITLE,
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "MemeMatch: find the meme that looks like you" }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivoBlack.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-dvh bg-cream text-ink antialiased">
        <ResultProvider>{children}</ResultProvider>
      </body>
    </html>
  );
}
