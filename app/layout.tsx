import type { Metadata } from "next";
import { Archivo_Black, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { ResultProvider } from "@/components/ResultProvider";

const archivoBlack = Archivo_Black({
  variable: "--font-archivo-black",
  subsets: ["latin"],
  weight: "400",
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "MemeMatch: Find the meme that looks like you",
  description:
    "Free, no signup. Upload a photo, we read your expression in your browser and match you to a meme with the same vibe.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivoBlack.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-screen bg-cream text-ink antialiased">
        <ResultProvider>{children}</ResultProvider>
      </body>
    </html>
  );
}
