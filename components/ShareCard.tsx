"use client";

import { useEffect, useState } from "react";
import type { Ref } from "react";
import { starburstPoints } from "@/components/StickerCell";
import { SITE_HOST } from "@/lib/site";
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

/** Neubrutalism skeleton laid over the card while it is being drawn to a PNG (or while the page loads). */
export function CardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`skeleton flex flex-col items-center justify-center p-6 ${className}`}>
      <div className="h-[72%] w-[90%] border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]" />
    </div>
  );
}

interface ShareCardProps {
  photoUrl: string;
  /** The meme shown as the hero. Its name is the image's alt text. */
  meme: MemeMatch;
  /** True while the PNG is being made; shows the skeleton over the card. */
  busy: boolean;
  onReadyChange: (ready: boolean) => void;
  cardRef: Ref<HTMLDivElement>;
}

/*
 * The card is only pictures: the meme, the user's photo and a tiny footer with the site's domain (NEXT_PUBLIC_SITE_URL). Everything inside
 * is sized in cqw (a % of the card's width), so it is the same picture on a phone and on desktop.
 * Borders, shadows and the 12px footer stay fixed in px. Do not use cqw on the card element itself:
 * it refers to the nearest container ABOVE it.
 */
export default function ShareCard({ photoUrl, meme, busy, onReadyChange, cardRef }: ShareCardProps) {
  const photo = usePhotoSrc(photoUrl);
  const { ready } = photo;

  useEffect(() => {
    onReadyChange(ready);
  }, [ready, onReadyChange]);

  return (
    <div className="share-card-wrap relative mx-auto">
      <div
        id="share-card"
        ref={cardRef}
        className="flex w-full flex-col rounded-sm border-4 border-ink bg-white shadow-[12px_12px_0_#111] [aspect-ratio:4/5] [container-type:inline-size]"
      >
        <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ padding: "4cqw 4cqw 0" }}>
          {/* Hero: a lavender block (tilted -2deg) with the starburst and the meme; the photo overlaps its bottom-left corner. */}
          <div className="relative mx-auto" style={{ width: "92cqw", height: "96cqw" }}>
            <div className="absolute inset-0 -rotate-2 border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]">
              <div className="absolute inset-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="absolute"
                  style={{ width: "82cqw", height: "82cqw" }}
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
                {/* The meme is about 80% of the card's width. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={meme.src} alt={meme.name} className="relative object-contain" style={{ width: "80cqw", height: "86cqw" }} />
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
        </div>

        <p className="pb-[2.5cqw] pt-[3cqw] text-center text-[12px] font-bold leading-none">{SITE_HOST}</p>
      </div>

      {(busy || !ready) && <CardSkeleton className="absolute inset-0 rounded-sm border-4 border-ink bg-cream" />}
    </div>
  );
}
