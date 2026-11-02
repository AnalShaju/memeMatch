import type { Meme } from "@/lib/memes";

/*
 * Picking the meme. Pure functions (no DOM, no model), so they can be tested on their own.
 *   similarity = dot product of the two fingerprints (both have length 1, so this is the cosine)
 *   final      = similarity                              (no "funny" value)
 *   final      = 0.85 * similarity + 0.15 * funny01      (a "funny" value, 0..10, shown as 0..1)
 * The winner is the highest final. Memes within TIE_MARGIN of the top are a tie, broken by a stable hash of the
 * user's fingerprint, so the same photo always gives the same meme.
 */

export const SIMILARITY_SHARE = 0.85;
export const FUNNY_SHARE = 0.15;
/** Memes whose final score is within this of the best are treated as tied. */
export const TIE_MARGIN = 0.005;
/** How many of the best memes the debug view lists. */
export const TOP_SHOWN = 5;
/** The "funny" rating scale in data/meme-labels.json: 0 to this. */
export const FUNNY_MAX = 10;

export interface Scored {
  meme: Meme;
  similarity: number;
  /** Funny value normalized to 0..1, or null when the meme has none. */
  funny: number | null;
  final: number;
}

export const dot = (a: readonly number[], b: readonly number[]): number => {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) sum += a[i] * b[i];
  return sum;
};

const funny01 = (value: number | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value / FUNNY_MAX)) : null;

/** Every meme that has a fingerprint, scored and sorted best first (equal scores: by id, so it is deterministic). */
export function rankMemes(user: readonly number[], memes: readonly Meme[]): Scored[] {
  return memes
    .filter((m) => m.embedding?.length === user.length)
    .map((meme) => {
      const similarity = dot(user, meme.embedding);
      const funny = funny01(meme.funny);
      return { meme, similarity, funny, final: funny === null ? similarity : SIMILARITY_SHARE * similarity + FUNNY_SHARE * funny };
    })
    .sort((a, b) => b.final - a.final || a.meme.id.localeCompare(b.meme.id));
}

/**
 * A stable number for a fingerprint: a 32-bit hash (FNV-1a) of its values rounded to 0.01. Rounding keeps
 * tiny numeric differences from changing it.
 */
export function embeddingHash(user: readonly number[]): number {
  let h = 0x811c9dc5;
  for (const v of user) {
    h ^= Math.round(v * 100) + 1000; // always positive
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface Pick {
  winner: Scored;
  /** All scored memes, best first. */
  ranked: Scored[];
  /** The memes within TIE_MARGIN of the best (just the winner when there is no tie). */
  tied: Scored[];
  /** The best TOP_SHOWN memes, always including the winner. */
  top: Scored[];
}

/** The single best meme for a fingerprint, or null when there are no memes with a fingerprint. */
export function pickMeme(user: readonly number[], memes: readonly Meme[]): Pick | null {
  const ranked = rankMemes(user, memes);
  if (ranked.length === 0) return null;
  // Sorted by id so the choice does not depend on the order of near-equal scores.
  const tied = ranked.filter((r) => r.final >= ranked[0].final - TIE_MARGIN).sort((a, b) => a.meme.id.localeCompare(b.meme.id));
  const winner = tied[embeddingHash(user) % tied.length];
  return { winner, ranked, tied, top: ranked.slice(0, Math.max(TOP_SHOWN, ranked.indexOf(winner) + 1)) };
}
