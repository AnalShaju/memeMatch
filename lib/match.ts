import type { MatchResult, MemeMatch } from "@/lib/types";
import { analyzeExpression } from "@/lib/expression";
import { loadMemes, MemesLoadError } from "@/lib/memes";
import { withStage } from "@/lib/stages";
import { memeSrc } from "@/lib/memeSrc";
import { displayScore, pickMemes, PICKS } from "@/lib/pick";

/** The loading screen stays up at least this long, even when the analysis is faster. */
export const MIN_LOADING_MS = 1500;

/* ------------------------------ privacy guard ------------------------------ */

const isDataUrl = (s: string) => s.startsWith("data:") || s.includes("data:image/");

/** True if a fetch body is, or contains, a Blob/File or a data URL (which is how a photo would travel). */
export function bodyHasPhoto(body: unknown): boolean {
  if (!body) return false;
  if (typeof Blob !== "undefined" && body instanceof Blob) return true;
  if (typeof body === "string") return isDataUrl(body);
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    for (const [, value] of body.entries()) {
      if (typeof value === "string" ? isDataUrl(value) : true) return true; // a non-string value is a File/Blob
    }
  }
  return false;
}

/**
 * Dev only (removed from production builds): the photo must never be sent anywhere, so warn
 * loudly if any fetch in the app is given a body with a Blob or a data URL.
 */
function installPrivacyGuard(): void {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return;
  const w = window as Window & { __memematchGuard?: boolean };
  if (w.__memematchGuard) return;
  w.__memematchGuard = true;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (bodyHasPhoto(init?.body)) {
      console.warn("[MemeMatch privacy] A fetch body contains a Blob or a data URL. The photo must never be sent anywhere.", input);
    }
    return original(input, init);
  };
}
installPrivacyGuard();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads the expression in the browser (MediaPipe) as a score for every label, then ranks the Imgflip
 * memes by how well their (weighted) labels fit those scores and picks 3 of the best (see lib/pick.ts).
 * The photo is only read locally by analyzeExpression; the only network calls here are
 * /api/memes and the meme images, and none of them carries the photo.
 * Throws NoFaceError / ModelLoadError (lib/expression) or MemesLoadError (lib/memes).
 */
export async function findMatch(
  photoUrl: string,
  onStage?: (stage: "analyzing" | "matching") => void,
): Promise<MatchResult> {
  const minimumWait = sleep(MIN_LOADING_MS);
  try {
    onStage?.("analyzing");
    const { label, confidence, top5, scores, inputs } = await analyzeExpression(photoUrl);
    onStage?.("matching");
    const memes = await withStage("loading memes", () => loadMemes());
    const picks = await withStage("picking", () => {
      const chosen = pickMemes(scores, memes);
      if (chosen.length < PICKS) throw new MemesLoadError("Not enough memes to pick from.");
      return chosen;
    });
    await minimumWait;

    // The title and vibe line use the top face label; each meme's score is its fit, shown as 60 to 95.
    const matches: MemeMatch[] = picks.map(({ meme, fit }) => ({
      id: meme.id,
      name: meme.name,
      src: memeSrc(meme.url),
      label: meme.label,
      score: displayScore(fit) / 100,
    }));
    return { photoUrl, label, matches, analysis: { confidence, top5, scores, inputs } };
  } catch (err) {
    await minimumWait; // errors also wait, so the screen does not flash
    throw err;
  }
}
