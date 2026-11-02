"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { getClipDownload, getServerClipDownload, subscribeClipDownload } from "@/lib/clip";

/** The real analysis time varies, so the bar eases toward full over about this long. */
const BAR_MS = 3000;

const MESSAGES = [
  "Consulting the meme archives...",
  "Searching your internet ancestors...",
  "Asking the meme council...",
  "Calculating your meme energy...",
] as const;

interface LoadingScreenProps {
  photoUrl: string;
  onCancel: () => void;
}

export default function LoadingScreen({
  photoUrl,
  onCancel,
}: LoadingScreenProps) {
  const [index, setIndex] = useState(0);
  // Real download progress of the model: only active on a first visit, while bytes are really coming in.
  const download = useSyncExternalStore(subscribeClipDownload, getClipDownload, getServerClipDownload);
  const percent = download.active && download.total > 0 ? Math.min(99, Math.floor((download.loaded / download.total) * 100)) : null;

  useEffect(() => {
    const id = setInterval(
      () => setIndex((i) => (i + 1) % MESSAGES.length),
      900,
    );
    return () => clearInterval(id);
  }, []);

  return (
    <section className="flex min-h-[70dvh] flex-col items-center justify-center pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-6 text-center sm:pt-10 short-landscape:min-h-0 short-landscape:flex-row short-landscape:gap-12 short-landscape:py-4">
      <div className="relative aspect-square w-[min(70vw,320px)] shrink-0 overflow-hidden short-landscape:w-[min(36vw,calc(100dvh-120px))] border-[3px] border-ink bg-lavender-tint shadow-[10px_10px_0_#111]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photoUrl}
          alt="Your photo"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="scan-line absolute inset-x-0 top-0 h-1 border-y border-ink bg-yellow"
        />
      </div>

      <div className="flex flex-col items-center">
        <div
          aria-hidden="true"
          className="bar-track mt-10 w-[min(70vw,320px)] shadow-[5px_5px_0_#111] short-landscape:mt-0"
        >
          {percent === null ? (
            <div
              className="bar-fill load-fill"
              style={{ animationDuration: `${BAR_MS}ms` }}
            />
          ) : (
            <div className="bar-fill" style={{ width: `${percent}%` }} />
          )}
        </div>

        <p
          role="status"
          aria-live="polite"
          className="mt-6 min-h-[3.5rem] max-w-[340px] font-heading text-xl leading-snug sm:text-2xl"
        >
          {percent === null ? MESSAGES[index] : `Loading the meme brain... ${percent}%`}
        </p>

        <Link
          href="/"
          onClick={onCancel}
          className="mt-4 inline-flex items-center text-base font-bold max-sm:mt-2 max-sm:min-h-11 pointer-coarse:mt-2 pointer-coarse:min-h-11 underline underline-offset-4"
        >
          Start over
        </Link>
      </div>
    </section>
  );
}
