"use client";

import { useEffect, useState } from "react";
import type { Ref } from "react";
import type { ExpressionLabel, MemeMatch } from "@/lib/types";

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
    <div aria-hidden="true" className={`skeleton flex flex-col gap-4 p-5 ${className}`}>
      <div className="flex gap-4">
        <div className="h-5 flex-1 border-[3px] border-ink bg-white" />
        <div className="h-5 flex-1 border-[3px] border-ink bg-white" />
      </div>
      <div className="flex flex-1 gap-4">
        <div className="flex-1 border-[3px] border-ink bg-white shadow-[6px_6px_0_#111]" />
        <div className="flex-1 border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]" />
      </div>
      <div className="h-8 w-4/5 self-center border-[3px] border-ink bg-white" />
      <div className="h-6 border-[3px] border-ink bg-white" />
    </div>
  );
}

interface ShareCardProps {
  photoUrl: string;
  label: ExpressionLabel;
  title: string;
  best: MemeMatch;
  percent: number;
  /** True while the PNG is being made; shows the skeleton over the card. */
  busy: boolean;
  onReadyChange: (ready: boolean) => void;
  cardRef: Ref<HTMLDivElement>;
}

/*
 * Every size inside the card is in cqw (a % of the card's width), so the card is
 * the same picture at 320px wide on a phone and 520px wide on desktop. Borders and
 * shadows stay fixed in px. Do not use cqw on the card element itself: it refers
 * to the nearest container ABOVE it.
 */
export default function ShareCard({ photoUrl, label, title, best, percent, busy, onReadyChange, cardRef }: ShareCardProps) {
  const photo = usePhotoSrc(photoUrl);
  const { ready } = photo;

  useEffect(() => {
    onReadyChange(ready);
  }, [ready, onReadyChange]);

  const labelCls = "font-heading uppercase leading-none";
  const labelSize = { fontSize: "max(11px, 3.4cqw)" };

  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div
        id="share-card"
        ref={cardRef}
        className="flex w-full flex-col rounded-sm border-4 border-ink bg-white shadow-[12px_12px_0_#111] [aspect-ratio:4/5] [container-type:inline-size]"
      >
        <div className="flex min-h-0 flex-1 flex-col" style={{ padding: "4.5cqw 4.5cqw 3cqw", gap: "2.2cqw" }}>
          {/* Labels + image panels share one grid so each label sits over its panel. */}
          <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[auto_1fr]" style={{ columnGap: "4.5cqw", rowGap: "2cqw" }}>
            <p className={labelCls} style={labelSize}>
              YOU
            </p>
            <p className={`${labelCls} text-right`} style={labelSize}>
              THE MATCH
            </p>

            <div className="relative min-h-0 overflow-hidden border-[3px] border-ink bg-lavender-tint shadow-[6px_6px_0_#111]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt="Your photo" className="absolute inset-0 h-full w-full object-cover" />
            </div>
            <div className="relative min-h-0 overflow-hidden border-[3px] border-ink bg-lavender shadow-[6px_6px_0_#111]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={best.src} alt={best.name} className="absolute inset-0 h-full w-full object-contain" style={{ padding: "2cqw" }} />
            </div>

            <span
              aria-hidden="true"
              className="absolute left-1/2 z-10 flex items-center justify-center rounded-full border-[3px] border-ink bg-yellow font-heading leading-none shadow-[3px_3px_0_#111]"
              style={{
                width: "max(40px, 11cqw)",
                height: "max(40px, 11cqw)",
                fontSize: "max(14px, 4cqw)",
                top: "55%",
                transform: "translate(-50%, -50%) rotate(-8deg)",
              }}
            >
              VS
            </span>
          </div>

          <h3 className="text-balance text-center font-heading leading-[1.05]" style={{ fontSize: "max(17px, 6.2cqw)" }}>
            {title}
          </h3>

          <div className="flex justify-center">
            <span
              className="bg-ink font-heading uppercase leading-none text-yellow"
              style={{ fontSize: "max(11px, 3.4cqw)", padding: "1.2cqw 2.6cqw" }}
            >
              VIBE: {label}
            </span>
          </div>

          <div className="flex items-center" style={{ gap: "3cqw" }}>
            <div className="bar-track flex-1">
              <div className="bar-fill" style={{ width: `${percent}%` }} />
            </div>
            <span className="font-heading leading-none" style={{ fontSize: "max(18px, 6cqw)" }}>
              {percent}%
            </span>
          </div>
          <p className="text-center font-bold leading-none" style={{ fontSize: "max(11px, 3cqw)" }}>
            Approximate score, just for fun.
          </p>
        </div>

        <div
          className="flex flex-wrap items-center justify-between border-t-[3px] border-ink bg-yellow font-bold leading-tight"
          style={{ fontSize: "max(10px, 2.8cqw)", padding: "2cqw 4.5cqw", columnGap: "3cqw", rowGap: "0.5cqw" }}
        >
          <span>Tag your friend and see if they match.</span>
          <span className="font-heading tracking-wide">[YOUR DOMAIN]</span>
        </div>
      </div>

      {(busy || !ready) && <CardSkeleton className="absolute inset-0 rounded-sm border-4 border-ink bg-cream" />}
    </div>
  );
}
