"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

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

  useEffect(() => {
    const id = setInterval(
      () => setIndex((i) => (i + 1) % MESSAGES.length),
      900,
    );
    return () => clearInterval(id);
  }, []);

  return (
    <section className="flex min-h-[70vh] flex-col items-center justify-center py-10 text-center">
      <div className="relative aspect-square w-[min(78vw,320px)] overflow-hidden border-[3px] border-ink bg-lavender-tint shadow-[10px_10px_0_#111]">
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

      <div
        aria-hidden="true"
        className="bar-track mt-10 w-[min(78vw,320px)] shadow-[5px_5px_0_#111]"
      >
        <div
          className="bar-fill load-fill"
          style={{ animationDuration: `${BAR_MS}ms` }}
        />
      </div>

      <p
        role="status"
        aria-live="polite"
        className="mt-6 min-h-[3.5rem] max-w-[340px] font-heading text-xl leading-snug sm:text-2xl"
      >
        {MESSAGES[index]}
      </p>

      <Link
        href="/"
        onClick={onCancel}
        className="mt-4 text-base font-bold underline underline-offset-4"
      >
        Start over
      </Link>
    </section>
  );
}
