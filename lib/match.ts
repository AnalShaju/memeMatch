import type { Candidate, MatchResult } from "@/lib/types";
import { embedPhoto } from "@/lib/clip";
import { loadMemes, MemesLoadError } from "@/lib/memes";
import { withStage } from "@/lib/stages";
import { memeSrc } from "@/lib/memeSrc";
import { pickMeme } from "@/lib/rank";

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
 * The whole match, in the browser: CLIP fingerprints the face (lib/clip.ts), every meme's saved fingerprint is
 * compared with it, and the closest one wins (lib/rank.ts). The same photo always gives the same meme.
 * The photo is only read locally by embedPhoto; the only network calls here are the model files, the saved
 * fingerprints and the meme images, and none of them carries the photo.
 * Throws NoFaceError / ModelLoadError (lib/face) or MemesLoadError (lib/memes).
 */
export async function findMatch(
  photoUrl: string,
  onStage?: (stage: "analyzing" | "matching") => void,
): Promise<MatchResult> {
  const minimumWait = sleep(MIN_LOADING_MS);
  try {
    onStage?.("analyzing");
    const face = await embedPhoto(photoUrl);
    onStage?.("matching");
    const memes = await withStage("loading memes", () => loadMemes());
    const started = performance.now();
    const found = await withStage("picking", () => {
      const result = pickMeme(face.embedding, memes);
      if (!result) throw new MemesLoadError("There are no memes to match against.");
      return result;
    });
    const matchMs = Math.round((performance.now() - started) * 10) / 10;
    await minimumWait;

    const { meme } = found.winner;
    const top5: Candidate[] = found.top.map((r) => ({
      name: r.meme.name,
      similarity: r.similarity,
      funny: r.funny,
      final: r.final,
      isWinner: r === found.winner,
    }));
    return {
      photoUrl,
      match: { id: meme.id, name: meme.name, src: memeSrc(meme.url), ...(meme.title ? { title: meme.title } : {}) },
      analysis: {
        top5,
        tied: found.tied.length,
        scored: found.ranked.length,
        cropThumbnail: face.cropThumbnail,
        canvasReport: face.canvasReport,
        timings: { ...face.timings, matchMs },
      },
    };
  } catch (err) {
    await minimumWait; // errors also wait, so the screen does not flash
    throw err;
  }
}
