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
import { titleFor, toPercent } from "@/lib/titles";
import { whyLine } from "@/lib/traits";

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

/** /result?debug=1: what the expression analysis saw. */
function DebugBox({ result }: { result: MatchResult }) {
  const { label, analysis, source, match } = result;
  return (
    <pre
      data-testid="debug"
      className="mx-auto mt-12 w-fit max-w-full overflow-x-auto rounded-sm bg-ink p-4 font-mono text-xs leading-relaxed text-yellow"
    >
      {[
        `source: face=${source?.face ?? "?"}  memes=${source?.memes ?? "?"}${source?.reason ? `  (${source.reason})` : ""}`,
        `label: ${label}`,
        `confidence: ${analysis ? analysis.confidence.toFixed(3) : "n/a (demo)"}`,
        ...(analysis?.top5.map((b) => `${b.name.padEnd(22)} ${b.score.toFixed(3)}`) ?? []),
        ...(analysis
          ? [
              "inputs: " + Object.entries(analysis.inputs).map(([n, v]) => `${n} ${v.toFixed(2)}`).join("  "),
              "face scores (sum 1):",
              ...Object.entries(analysis.scores)
                .sort((a, b) => b[1] - a[1])
                .map(([n, v]) => `  ${n.padEnd(9)} ${v.toFixed(3)}`),
              "vector: " + analysis.blendshapes.join(","),
              `top ${analysis.candidates.length} candidates (fit = 0.6*cosine + 0.4*labels, or 0.9*labels without a fingerprint):`,
              ...analysis.candidates.map(
                (c, i) =>
                  `  ${i + 1}. ${c.fit.toFixed(3)}  ${c.name}  (${
                    c.usedFingerprint ? `0.6*cos ${c.similarity!.toFixed(2)} + 0.4*labels ${c.labelFit.toFixed(2)}` : `0.9*labels ${c.labelFit.toFixed(2)}`
                  })${c.isWinner ? "  <- WINNER" : ""}`,
              ),
              analysis.tied > 1
                ? `${analysis.tied} memes were within 2% of the top fit: the tie was broken by a stable hash of the face`
                : "no near-tie: the winner is simply the highest fit",
            ]
          : []),
        `traits: ${result.traits?.length ? result.traits.join(" | ") : "(none)"}`,
        `winner: ${match.name} (${Math.round(match.score * 100)}%, ${match.label}, ${match.usedFingerprint ? "fingerprint" : "labels only"})`,
      ].join("\n")}
    </pre>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen overflow-x-clip border-l-[10px] border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[760px] px-3 pb-6 sm:px-4">{children}</main>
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
  const { status: flow, photoUrl, result: flowResult, error, errorStage, run: startMatch, reset } = useFlow();
  const useDemo = demo && flow === "idle";

  // Start the analysis once the photo is ready. run() ignores repeat calls, so React strict
  // mode's double effect cannot start it twice.
  useEffect(() => {
    if (flow === "photo-ready") startMatch();
  }, [flow, startMatch]);

  const result = useDemo ? DEMO_RESULT : flow === "done" ? flowResult : null;

  // Fixed data must never pass for a real result: say so in the console.
  useEffect(() => {
    if (useDemo) console.warn("[MemeMatch] showing DEMO data (fixed label and placeholder memes) because the URL has ?demo=1");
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
        <section className="flex min-h-[60vh] items-center justify-center py-10">
          <div
            role="alert"
            data-testid="error"
            className="max-w-[420px] rounded-sm border-[3px] border-ink bg-yellow p-6 text-center shadow-[8px_8px_0_#111]"
          >
            <p className="font-heading text-2xl leading-tight">
              {ERROR_COPY[error ?? "other"]}
            </p>
            {errorStage && (
              <p data-testid="error-stage" className="mt-3 text-xs font-bold opacity-70">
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
  // The meme's own title when it has one, otherwise the title for the detected expression.
  const title = hero.title ?? titleFor(result.label);
  const disabled = exporting || !photoReady;

  return (
    <PageShell>
      <div className="reveal">
        <div className="mt-8 sm:mt-10">
          <ShareCard
            photoUrl={result.photoUrl}
            title={title}
            blurb={hero.blurb}
            why={whyLine(result.traits ?? [], hero.name)}
            meme={hero}
            busy={exporting}
            onReadyChange={onReadyChange}
            cardRef={cardRef}
          />
        </div>

        {/* 48px (mt-12) between the card, the actions and the score line. The status message is positioned
            inside that gap so it never changes the spacing. */}
        <div className="relative mt-12 flex flex-col items-center gap-6">
          <div className="flex w-full flex-col items-stretch justify-center gap-5 sm:w-auto sm:flex-row sm:items-center">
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
          </div>

          <Link
            href="/"
            onClick={startOver}
            className="text-base font-bold underline underline-offset-4"
          >
            Get another meme
          </Link>

          <p
            role="status"
            aria-live="polite"
            className="absolute inset-x-0 top-full mt-3 text-center text-sm font-bold"
          >
            {status}
          </p>
        </div>

        <p className="mt-12 text-center text-sm">
          {toPercent(hero.score)}% match. Just for fun.
        </p>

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
