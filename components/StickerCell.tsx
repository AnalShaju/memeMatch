"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";

/** 14-point jagged starburst polygon in a 100x100 box. */
export function starburstPoints(): string {
  const spikes = 14;
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 49 : i % 4 === 1 ? 36 : 40;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

/**
 * Flat yellow starburst (no texture, no blur) with a 3px ink outline, 1.3x its
 * sticker. It sits behind the sticker inside the sticker's own cell and is pulled
 * 8px in from the edge facing the drop zone so it never reaches it.
 */
function Starburst({ side }: { side: "left" | "right" | "center" }) {
  const anchor: CSSProperties =
    side === "left" ? { right: "8px" } : side === "right" ? { left: "8px" } : { left: "50%", marginLeft: "-65%" };
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute -z-10 h-[130%] w-[130%]"
      style={{ top: "50%", transform: "translateY(-50%)", filter: "drop-shadow(4px 4px 0 #111)", ...anchor }}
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
  );
}

interface StickerCellProps {
  name: string;
  src: string;
  /** Pixel size of the image file; reserves the box so nothing shifts while loading. */
  width: number;
  height: number;
  rotate: number;
  starburst?: boolean;
  side: "left" | "right" | "center";
  /** CSS width of the cell and its upper bound. */
  cssWidth: string;
  maxWidth: string;
  className?: string;
}

/**
 * One decorative sticker in its own grid cell. If the image fails to load the
 * whole cell (starburst included) becomes invisible, which keeps its box so the
 * layout does not move, and the cause is logged to the console.
 */
export default function StickerCell({
  name,
  src,
  width,
  height,
  rotate,
  starburst,
  side,
  cssWidth,
  maxWidth,
  className = "",
}: StickerCellProps) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  function fail(): void {
    setFailed(true);
    console.warn(
      `[StickerField] "${name}" could not load (${src}). Hiding it. Check that the file exists in public/stickers and matches manifest.json, or rerun "npm run stickers".`,
    );
  }

  // An image can fail before React hydrates; catch that case too.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) fail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`relative z-20 shrink-0 ${failed ? "invisible" : ""} ${className}`}
      style={{ width: cssWidth, maxWidth }}
    >
      {starburst && <Starburst side={side} />}
      <div className="sticker-tilt" style={{ "--r": `${rotate}deg` } as CSSProperties}>
        <Image
          ref={imgRef}
          src={src}
          alt=""
          aria-hidden="true"
          width={width}
          height={height}
          sizes="(min-width: 640px) 220px, 100px"
          onError={fail}
          className="block h-auto w-full"
          style={{ filter: "drop-shadow(5px 5px 0 #111)" }}
        />
      </div>
    </div>
  );
}

let warnedEmpty = false;

/** Renders nothing; logs once (in the browser console) why no stickers are shown. */
export function EmptyStickerWarning() {
  useEffect(() => {
    if (warnedEmpty) return;
    warnedEmpty = true;
    console.warn(
      "[StickerField] No stickers to show: public/stickers/manifest.json is empty. Approve ids in APPROVED_STICKER_IDS (config/stickers.ts) and run \"npm run stickers\".",
    );
  }, []);
  return null;
}
