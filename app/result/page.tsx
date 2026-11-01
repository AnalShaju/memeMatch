"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ShareCard, { CardSkeleton } from "@/components/ShareCard";
import TopMatches from "@/components/TopMatches";
import LoadingScreen from "@/components/LoadingScreen";
import { usePhoto } from "@/components/ResultProvider";
import { cardToBlob, downloadBlob, shareBlob } from "@/lib/exportCard";
import { DEMO_RESULT } from "@/lib/demo";
import { findMatch } from "@/lib/match";
import type { MatchResult } from "@/lib/types";
import { titleFor, toPercent } from "@/lib/titles";

const iconProps = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen overflow-x-clip border-l-[10px] border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[760px] px-4 pb-6">{children}</main>
      <Footer />
    </div>
  );
}

type MatchState =
  | { status: "loading" }
  | { status: "done"; result: MatchResult }
  | { status: "error" };

function ResultContent() {
  const router = useRouter();
  const demo = useSearchParams().get("demo") === "1";
  const { photoUrl, clearPhoto } = usePhoto();
  const useDemo = demo && !photoUrl;

  const [match, setMatch] = useState<MatchState>({ status: "loading" });
  const startedFor = useRef<string | null>(null);

  // Run the (mock) match once per photo. The ref guard makes React strict mode's
  // double-mount in dev start it only once.
  useEffect(() => {
    if (!photoUrl || startedFor.current === photoUrl) return;
    startedFor.current = photoUrl;
    findMatch(photoUrl).then(
      (result) =>
        setMatch(
          result.matches.length > 0
            ? { status: "done", result }
            : { status: "error" },
        ),
      (err) => {
        console.error("[MemeMatch] findMatch failed", err);
        setMatch({ status: "error" });
      },
    );
  }, [photoUrl]);

  const result = useDemo
    ? DEMO_RESULT
    : match.status === "done"
      ? match.result
      : null;

  const cardRef = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const [photoReady, setPhotoReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");

  // No photo (page refresh, direct visit): back to the start.
  const missing = !photoUrl && !useDemo;
  useEffect(() => {
    if (missing && !leaving.current) router.replace("/");
  }, [missing, router]);

  function startOver() {
    leaving.current = true;
    clearPhoto();
  }

  const matches = useMemo(
    () =>
      result
        ? [...result.matches].sort((a, b) => b.score - a.score).slice(0, 3)
        : [],
    [result],
  );

  const onReadyChange = useCallback(
    (ready: boolean) => setPhotoReady(ready),
    [],
  );

  async function run(action: "download" | "share") {
    const node = cardRef.current;
    if (!node || exporting) return;
    setExporting(true);
    setStatus("Preparing your card...");
    try {
      const blob = await cardToBlob(node);
      if (action === "share" && (await shareBlob(blob))) {
        setStatus("");
        return;
      }
      downloadBlob(blob);
      setStatus(
        action === "share" ? "Saved. Post it and tag a friend." : "Saved",
      );
    } catch (err) {
      // Closing the share sheet rejects with AbortError: not a failure.
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatus("");
      } else {
        console.error("[MemeMatch] Card export failed", err);
        setStatus("Couldn't make the card. Try again.");
      }
    } finally {
      setExporting(false);
    }
  }

  if (missing) {
    return (
      <PageShell>
        <CardSkeleton className="mx-auto mt-10 w-full max-w-[520px] rounded-sm border-4 border-ink bg-cream [aspect-ratio:4/5]" />
      </PageShell>
    );
  }

  if (match.status === "error" && !useDemo) {
    return (
      <PageShell>
        <section className="flex min-h-[60vh] items-center justify-center py-10">
          <div
            role="alert"
            className="max-w-[420px] rounded-sm border-[3px] border-ink bg-yellow p-6 text-center shadow-[8px_8px_0_#111]"
          >
            <p className="font-heading text-2xl leading-tight">
              Something went wrong. Try another photo.
            </p>
            <Link
              href="/"
              onClick={startOver}
              className="btn-brutal mt-6 bg-white text-lg"
            >
              Start over
            </Link>
          </div>
        </section>
      </PageShell>
    );
  }

  if (!result) {
    return (
      <PageShell>
        <LoadingScreen photoUrl={photoUrl!} onCancel={startOver} />
      </PageShell>
    );
  }

  const best = matches[0];
  const title = titleFor(result.label);
  const disabled = exporting || !photoReady;

  return (
    <PageShell>
      <div className="reveal">
        <h1
          className="mt-8 text-center font-heading sm:mt-10"
          style={{ fontSize: "clamp(32px, 7vw, 64px)", lineHeight: 1.05 }}
        >
          <span className="mb-3 block">You are</span>
          <span className="slab block">
            <span className="slab-outer block">
              <span className="slab-inner block px-5 py-5 sm:px-8 sm:py-6">
                {title}
              </span>
            </span>
          </span>
        </h1>

        <div className="mt-12">
          <ShareCard
            photoUrl={result.photoUrl}
            label={result.label}
            title={title}
            best={best}
            percent={toPercent(best.score)}
            busy={exporting}
            onReadyChange={onReadyChange}
            cardRef={cardRef}
          />
        </div>

        <div className="mt-12 flex flex-col items-stretch justify-center gap-5 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={disabled}
            onClick={() => run("download")}
            className="btn-brutal bg-yellow text-lg"
          >
            <svg {...iconProps}>
              <path d="M12 4v11M7 10.5l5 5 5-5" />
              <path d="M4 19h16" />
            </svg>
            Download card
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => run("share")}
            className="btn-brutal bg-lavender text-lg"
          >
            <svg {...iconProps}>
              <circle cx="18" cy="5" r="2.5" />
              <circle cx="6" cy="12" r="2.5" />
              <circle cx="18" cy="19" r="2.5" />
              <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
            </svg>
            Share
          </button>
          <Link
            href="/"
            onClick={startOver}
            className="btn-brutal bg-white text-lg"
          >
            Get another meme
          </Link>
        </div>

        <p
          role="status"
          aria-live="polite"
          className="mt-5 min-h-6 text-center text-base font-bold"
        >
          {status}
        </p>

        <TopMatches matches={matches} />
      </div>
    </PageShell>
  );
}

export default function ResultPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <CardSkeleton className="mx-auto mt-10 w-full max-w-[520px] rounded-sm border-4 border-ink bg-cream [aspect-ratio:4/5]" />
        </PageShell>
      }
    >
      <ResultContent />
    </Suspense>
  );
}
