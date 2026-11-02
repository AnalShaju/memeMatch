"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ShareCard, { CardSkeleton } from "@/components/ShareCard";
import LoadingScreen from "@/components/LoadingScreen";
import { useFlow } from "@/components/ResultProvider";
import { cardToBlob, downloadBlob, shareBlob } from "@/lib/exportCard";
import { DEMO_RESULT } from "@/lib/demo";
import type { MatchResult } from "@/lib/types";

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

/** /result?debug=1: what CLIP saw and how the winner was picked. */
function DebugBox({ result }: { result: MatchResult }) {
  const { analysis, source, match } = result;
  const cr = analysis?.canvasReport;
  const t = analysis?.timings;
  return (
    <>
      {analysis && (
        <div data-testid="debug-images" className="mx-auto mt-12 flex w-fit max-w-full flex-wrap items-start gap-4 rounded-sm bg-ink p-4 font-mono text-xs text-yellow">
          {cr?.thumbnail && (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cr.thumbnail} alt="The canvas passed to MediaPipe" className="max-h-[200px]" />
              <figcaption className="mt-1">canvas given to MediaPipe</figcaption>
            </figure>
          )}
          {analysis.cropThumbnail && (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-testid="debug-crop" src={analysis.cropThumbnail} alt="The face crop CLIP saw" className="size-[200px]" />
              <figcaption className="mt-1">face crop the model saw</figcaption>
            </figure>
          )}
        </div>
      )}
      <pre
        data-testid="debug"
        className="mx-auto mt-4 w-fit max-w-full overflow-x-auto rounded-sm bg-ink p-4 font-mono text-xs leading-relaxed text-yellow"
      >
        {[
          `source: clip${source?.reason ? `  (${source.reason})` : ""}`,
          ...(cr
            ? [`canvas: ${cr.canvasWidth}x${cr.canvasHeight} (decoded ${cr.bitmapWidth}x${cr.bitmapHeight}) stddev ${cr.luminanceStdDev.toFixed(1)} ${cr.blank ? "BLANK!" : "not blank"} url ${cr.photoUrl}`]
            : []),
          ...(analysis && t
            ? [
                `model load: ${t.modelLoadMs} ms   face find: ${t.detectMs} ms   clip: ${t.embedMs} ms   matching: ${t.matchMs} ms   (${analysis.scored} memes scored)`,
                "top 5 (final = similarity, or 0.85*similarity + 0.15*funny when the meme has a funny value):",
                ...analysis.top5.map(
                  (c, i) =>
                    `  ${i + 1}. final ${c.final.toFixed(4)}  similarity ${c.similarity.toFixed(4)}  funny ${c.funny === null ? "-" : c.funny.toFixed(2)}  ${c.name}${c.isWinner ? "  <- WINNER" : ""}`,
                ),
                analysis.tied > 1
                  ? `${analysis.tied} memes were within 0.005 of the top score: the tie was broken by a stable hash of the face`
                  : "no near-tie: the winner is simply the highest score",
              ]
            : []),
          `title: ${match.title ?? "(none)"}`,
          `winner: ${match.name}`,
        ].join("\n")}
      </pre>
    </>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh overflow-x-clip border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[760px] pb-0 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pb-6">
        {children}
      </main>
      <Footer />
    </div>
  );
}

const ERROR_COPY = {
  "no-face": "No face found. Try a clearer, front-facing photo.",
  model: "Couldn't load the face scanner. Refresh and try again.",
  memes: "Couldn't load memes. Try again.",
  other: "Something went wrong. Try another photo.",
} as const;

function ResultContent() {
  const router = useRouter();
  const params = useSearchParams();
  const demo = params.get("demo") === "1";
  const debug = params.get("debug") === "1";
  const {
    status: flow,
    photoUrl,
    result: flowResult,
    error,
    errorStage,
    run: startMatch,
    reset,
  } = useFlow();
  const useDemo = demo && flow === "idle";

  // Start the analysis once the photo is ready. run() ignores repeat calls, so React strict
  // mode's double effect cannot start it twice.
  useEffect(() => {
    if (flow === "photo-ready") startMatch();
  }, [flow, startMatch]);

  const result = useDemo ? DEMO_RESULT : flow === "done" ? flowResult : null;

  // Fixed data must never pass for a real result: say so in the console.
  useEffect(() => {
    if (useDemo)
      console.warn(
        "[MemeMatch] showing DEMO data (fixed label and placeholder memes) because the URL has ?demo=1",
      );
  }, [useDemo]);

  const cardRef = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const [photoReady, setPhotoReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");

  // No photo (page refresh, direct visit): back to the start.
  const missing = flow === "idle" && !useDemo;
  useEffect(() => {
    if (missing && !leaving.current) router.replace("/");
  }, [missing, router]);

  function startOver() {
    leaving.current = true;
    reset();
  }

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
        <CardSkeleton className="mx-auto mt-10 w-full max-w-[480px] rounded-sm border-4 border-ink bg-cream [aspect-ratio:4/5]" />
      </PageShell>
    );
  }

  if (flow === "error" && !useDemo) {
    return (
      <PageShell>
        <section className="flex min-h-[60dvh] items-center justify-center py-10">
          <div
            role="alert"
            data-testid="error"
            className="max-w-[420px] rounded-sm border-[3px] border-ink bg-yellow p-6 text-center shadow-[8px_8px_0_#111]"
          >
            <p className="font-heading text-2xl leading-tight">
              {ERROR_COPY[error ?? "other"]}
            </p>
            {errorStage && (
              <p
                data-testid="error-stage"
                className="mt-3 text-xs font-bold opacity-70"
              >
                Stage: {errorStage}
              </p>
            )}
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
        <LoadingScreen photoUrl={photoUrl ?? ""} onCancel={startOver} />
      </PageShell>
    );
  }

  const hero = result.match;
  const disabled = exporting || !photoReady;

  return (
    <PageShell>
      <div className="reveal">
        {/* No visible text on the page apart from the buttons, but screen readers still get a heading. */}
        <h1 className="sr-only">Your meme match</h1>
        {/* Phones: card above, buttons below. A phone held sideways: card left, buttons right (see .result-layout). */}
        <div className="result-layout">
          <div className="result-card mt-5 sm:mt-10">
            <ShareCard
              photoUrl={result.photoUrl}
              meme={hero}
              busy={exporting}
              onReadyChange={onReadyChange}
              cardRef={cardRef}
            />
          </div>

          {/* 48px (mt-12) between the card and the actions on larger screens, 32px on phones. The status message
            is positioned just below the actions, so it never changes the spacing. The bottom padding keeps the
            buttons clear of a phone's home bar. */}
          <div className="result-actions relative mt-8 flex w-full flex-col items-center gap-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mt-12 sm:gap-6 sm:pb-0">
            <div className="result-buttons flex w-full flex-col items-stretch justify-center gap-4 sm:w-auto sm:flex-row sm:items-center sm:gap-5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => run("download")}
                aria-label="Download card as a PNG image"
                className="btn-brutal bg-yellow text-lg max-sm:min-h-[52px]"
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
                aria-label="Share your card"
                className="btn-brutal bg-lavender text-lg max-sm:min-h-[52px]"
              >
                <svg {...iconProps}>
                  <circle cx="18" cy="5" r="2.5" />
                  <circle cx="6" cy="12" r="2.5" />
                  <circle cx="18" cy="19" r="2.5" />
                  <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
                </svg>
                Share
              </button>
            </div>

            <Link
              href="/"
              onClick={startOver}
              className="inline-flex items-center text-base font-bold underline underline-offset-4 max-sm:min-h-11 pointer-coarse:min-h-11 sm:pointer-fine:text-sm"
            >
              Get another meme
            </Link>

            <p
              role="status"
              aria-live="polite"
              className="absolute inset-x-0 top-full mt-3 text-center text-base font-bold"
            >
              {status}
            </p>
          </div>
        </div>

        {debug && <DebugBox result={result} />}
      </div>
    </PageShell>
  );
}

export default function ResultPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <CardSkeleton className="mx-auto mt-10 w-full max-w-[480px] rounded-sm border-4 border-ink bg-cream [aspect-ratio:4/5]" />
        </PageShell>
      }
    >
      <ResultContent />
    </Suspense>
  );
}
