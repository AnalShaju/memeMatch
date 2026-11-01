import type { Metadata, Viewport } from "next";
import { Archivo_Black, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { ResultProvider } from "@/components/ResultProvider";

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

export const metadata: Metadata = {
  title: "MemeMatch: Find the meme that looks like you",
  description:
    "Free, no signup. Upload a photo, we read your expression in your browser and match you to a meme with the same vibe.",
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
