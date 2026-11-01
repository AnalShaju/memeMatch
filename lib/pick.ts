import type { Meme } from "@/lib/memes";
import type { ExpressionLabel } from "@/lib/types";

export type FaceScores = Record<ExpressionLabel, number>;

export interface RankedMeme {
  meme: Meme;
  /** How well the meme fits the face, 0..1: sum over labels of faceScore * memeWeight. */
  fit: number;
}

export const PICKS = 3;
/** Memes are picked from this many of the best fits. */
export const TOP_N = 12;
/** Memes shown in the last this-many results are avoided when the pool allows it. */
export const RESULT_HISTORY = 6;

/** In-memory only: ids of the memes in each of the last RESULT_HISTORY results, newest first. */
let recentResults: string[][] = [];

export function resetPickHistory(): void {
  recentResults = [];
}

/** Fit(meme) = sum over labels of faceScores[label] * meme.labels[label]. */
export function fitOf(meme: Meme, faceScores: FaceScores): number {
  let fit = 0;
  for (const [label, weight] of Object.entries(meme.labels) as [ExpressionLabel, number][]) {
    fit += (faceScores[label] ?? 0) * weight;
  }
  return fit;
}

/** Every meme with its fit, best first. Ties go to the name alphabetically (deterministic). */
export function rankMemes(faceScores: FaceScores, memes: Meme[]): RankedMeme[] {
  return memes
    .map((meme) => ({ meme, fit: fitOf(meme, faceScores) }))
    .sort((a, b) => b.fit - a.fit || a.meme.name.localeCompare(b.meme.name));
}

/** Display score 60..95 from the fit (approximate, and labeled as such in the UI). */
export function displayScore(fit: number): number {
  return Math.round(Math.min(95, Math.max(60, 60 + fit * 35)));
}

const nameKey = (m: Meme) => m.name.trim().toLowerCase();

/**
 * The candidates for this pick: the top TOP_N fits, minus memes shown in the last RESULT_HISTORY results.
 * If that would leave fewer than PICKS different names, the history is shortened (last 5 results, 4, ...)
 * until the pool allows it.
 */
function candidates(top: RankedMeme[]): RankedMeme[] {
  const needed = Math.min(PICKS, new Set(top.map((r) => nameKey(r.meme))).size);
  for (let k = Math.min(RESULT_HISTORY, recentResults.length); k >= 0; k--) {
    const avoid = new Set(recentResults.slice(0, k).flat());
    const pool = top.filter((r) => !avoid.has(r.meme.id));
    if (new Set(pool.map((r) => nameKey(r.meme))).size >= needed) return pool;
  }
  return top;
}

/**
 * Picks 3 memes: weighted random from the top 12 by fit (weight = fit squared, so better fits come up
 * more often but are not guaranteed), no repeated names, avoiding recent results when possible.
 * Returned best fit first. Only the meme LIST may be cached elsewhere; this re-draws on every call.
 */
export function pickMemes(faceScores: FaceScores, memes: Meme[], random: () => number = Math.random): RankedMeme[] {
  const top = rankMemes(faceScores, memes).slice(0, TOP_N);
  const pool = candidates(top);
  const picks: RankedMeme[] = [];
  const usedNames = new Set<string>();

  for (let n = 0; n < PICKS; n++) {
    let options = pool.filter((r) => !usedNames.has(nameKey(r.meme)));
    // Recent-avoidance left too little to choose from: fall back to the whole top list.
    if (options.length === 0) options = top.filter((r) => !usedNames.has(nameKey(r.meme)));
    if (options.length === 0) break;

    const weights = options.map((r) => r.fit * r.fit + 1e-9); // the epsilon keeps a pool of all-zero fits pickable
    let roll = random() * weights.reduce((a, b) => a + b, 0);
    let chosen = options[options.length - 1];
    for (let i = 0; i < options.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = options[i];
        break;
      }
    }
    picks.push(chosen);
    usedNames.add(nameKey(chosen.meme));
  }

  recentResults = [picks.map((r) => r.meme.id), ...recentResults].slice(0, RESULT_HISTORY);
  return picks.sort((a, b) => b.fit - a.fit);
}
