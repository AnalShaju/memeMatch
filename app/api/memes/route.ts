import { connection } from "next/server";
import snapshot from "@/data/meme-labels.json";
import type { ExpressionLabel } from "@/lib/types";

/**
 * GET /api/memes: the labeled meme list for the matcher.
 * Takes no input: the user's photo is never sent here.
 */

export interface LabeledMeme {
  id: string;
  name: string;
  url: string;
  /** Primary label. */
  label: ExpressionLabel;
  /** Weight per label: the primary is 1.0, up to 2 secondaries are 0.3 to 0.6. */
  labels: Partial<Record<ExpressionLabel, number>>;
  /** The meme face's 35 expressive blendshapes (lib/blendshapes.ts order), or null when it has no single clear face. */
  blendshapes: number[] | null;
  /** Short witty caption (8 words at most). */
  blurb?: string;
  /** A fun title for whoever matches this meme. */
  title?: string;
}

const SNAPSHOT = snapshot as unknown as LabeledMeme[];
const TIMEOUT_MS = 5000;
const DAY = 86400;

/**
 * Fresh image URLs by template id, from Imgflip. Next caches a successful response for a day
 * (`next.revalidate`) and never caches a failure. This is deliberately NOT a "use cache" function:
 * production builds redact errors thrown inside those, and the real reason is what we want to report.
 */
async function fetchFreshUrls(): Promise<Record<string, string>> {
  const res = await fetch("https://api.imgflip.com/get_memes", {
    next: { revalidate: DAY },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Imgflip responded ${res.status}`);
  const json = (await res.json()) as { success: boolean; data?: { memes: { id: string; url: string }[] } };
  if (!json.success || !json.data) throw new Error("Imgflip get_memes was not successful");
  return Object.fromEntries(json.data.memes.map((m) => [m.id, m.url]));
}

export async function GET() {
  // Always evaluated per request, so a failed upstream call can never be frozen in at build time.
  await connection();

  let fresh: Record<string, string> = {};
  let source: "live" | "snapshot" = "live";
  let reason = "";
  try {
    fresh = await fetchFreshUrls();
  } catch (err) {
    source = "snapshot"; // Imgflip failed or timed out: serve data/meme-labels.json with each entry's saved url
    reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.warn("[api/memes] Imgflip unavailable, serving the snapshot:", err instanceof Error ? err.message : err);
  }

  // Only labeled memes (the snapshot), using the fresh URL when Imgflip has one.
  const memes: LabeledMeme[] = SNAPSHOT.map((m) => ({ id: m.id, name: m.name, url: fresh[m.id] ?? m.url, label: m.label, labels: m.labels, blendshapes: m.blendshapes ?? null, ...(m.blurb ? { blurb: m.blurb } : {}), ...(m.title ? { title: m.title } : {}) }));

  return Response.json(memes, {
    headers: {
      // A snapshot answer is cached briefly so the live list comes back soon after Imgflip recovers.
      "Cache-Control": source === "live" ? "public, s-maxage=86400, stale-while-revalidate=604800" : "public, s-maxage=300, stale-while-revalidate=600",
      "X-Memes-Source": source, // "live" = fresh Imgflip urls, "snapshot" = saved urls
      // Header values must be plain ASCII on one line.
      ...(reason ? { "X-Memes-Reason": reason.replace(/[^ -~]/g, "?").slice(0, 160) } : {}),
    },
  });
}
