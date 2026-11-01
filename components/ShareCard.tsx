"use client";

import { useEffect, useState } from "react";
import type { Ref } from "react";
import { starburstPoints } from "@/components/StickerCell";
import type { MemeMatch } from "@/lib/types";

const MAX_PHOTO_SIDE = 1400;

/**
 * html-to-image cannot export blob: URLs when cacheBust is on (it appends a
 * query string), so an object URL is redrawn into a downscaled JPEG data URL.
 * It lives in memory only, like the object URL itself.
 */
function usePhotoSrc(url: string): { src: string; ready: boolean } {
  const needsInline = url.startsWith("blob:");
  const [inlined, setInlined] = useState<{ from: string; src: string } | null>(null);

  useEffect(() => {
    if (!needsInline) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      setInlined({ from: url, src: canvas.toDataURL("image/jpeg", 0.92) });
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url, needsInline]);

  if (!needsInline) return { src: url, ready: true };
  const done = inlined?.from === url;
  return { src: done ? inlined.src : url, ready: done };
}

/** Neubrutalism skeleton laid over the card while it is being drawn to a PNG. */
export function CardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`skeleton flex flex-col items-center gap-5 p-6 ${className}`}>
      <div className="h-[55%] w-[86%] border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]" />
      <div className="h-8 w-3/4 border-[3px] border-ink bg-white" />
      <div className="h-4 w-1/3 border-[3px] border-ink bg-white" />
    </div>
  );
}

interface ShareCardProps {
  photoUrl: string;
  /** The meme's own title, or the title for the detected expression. */
  title: string;
  /** The meme's short caption, shown in small text under the title when it has one. */
  blurb?: string;
  /** "Why: worried brows + dropped jaw = Futurama Fry energy" */
  why: string;
  /** The meme shown as the hero. Changing it fades the new one in. */
  meme: MemeMatch;
  /** True while the PNG is being made; shows the skeleton over the card. */
  busy: boolean;
  onReadyChange: (ready: boolean) => void;
  cardRef: Ref<HTMLDivElement>;
}

/*
 * Every size inside the card is in cqw (a % of the card's width), so the card is
 * the same picture on a phone and on desktop. 7.08cqw = 34px and 3.33cqw = 16px at
 * the 480px maximum. Borders and shadows stay fixed in px. Do not use cqw on the
 * card element itself: it refers to the nearest container ABOVE it.
 */
export default function ShareCard({ photoUrl, title, blurb, why, meme, busy, onReadyChange, cardRef }: ShareCardProps) {
  const photo = usePhotoSrc(photoUrl);
  const { ready } = photo;

  useEffect(() => {
    onReadyChange(ready);
  }, [ready, onReadyChange]);

  return (
    <div className="relative mx-auto w-full max-w-[480px]">
      <div
        id="share-card"
        ref={cardRef}
        className="flex w-full flex-col rounded-sm border-4 border-ink bg-white shadow-[12px_12px_0_#111] [aspect-ratio:4/5] [container-type:inline-size]"
      >
        <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ padding: "5cqw 4cqw 2cqw" }}>
          {/* Hero: lavender block (tilted -2deg) holding the starburst and the meme; the photo overlaps its bottom-left corner. */}
          <div className="relative mx-auto" style={{ width: "86cqw", height: "68cqw" }}>
            <div className="absolute inset-0 -rotate-2 border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]">
              <div className="absolute inset-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="absolute"
                  style={{ width: "64cqw", height: "64cqw" }}
                >
                  <polygon
                    points={starburstPoints()}
                    fill="#FFE500"
                    stroke="#111"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={meme.src}
                  alt={meme.name}
                  className="relative object-contain"
                  style={{ width: "70cqw", height: "58cqw" }}
                />
              </div>
            </div>

            <div
              className="absolute rotate-6 overflow-hidden border-[3px] border-ink bg-lavender-tint shadow-[5px_5px_0_#111]"
              style={{ width: "22cqw", height: "22cqw", left: "-3cqw", bottom: "-9cqw" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt="Your photo" className="h-full w-full object-cover" />
            </div>
          </div>

          <div className="text-center" style={{ marginTop: "12cqw" }}>
            <h1 className="text-balance font-heading leading-[1.05]" style={{ fontSize: "max(20px, 7.08cqw)" }}>
              {title}
            </h1>
            {blurb && (
              <p className="text-balance font-medium leading-snug opacity-70" style={{ fontSize: "max(11px, 2.7cqw)", marginTop: "1.6cqw" }}>
                {blurb}
              </p>
            )}
            <p className="mx-auto text-balance font-bold leading-snug" style={{ fontSize: "max(12px, 3cqw)", marginTop: "2cqw", maxWidth: "88cqw" }}>
              {why}
            </p>
          </div>
        </div>

        <p className="pb-[2.5cqw] text-center font-bold leading-none" style={{ fontSize: "max(9px, 2.2cqw)" }}>
          [YOUR DOMAIN]
        </p>
      </div>

      {(busy || !ready) && <CardSkeleton className="absolute inset-0 rounded-sm border-4 border-ink bg-cream" />}
    </div>
  );
}
