import { cosine } from "@/lib/blendshapes";
import type { BlendshapeVector } from "@/lib/blendshapes";
import type { Meme } from "@/lib/memes";
import type { ExpressionLabel } from "@/lib/types";

export type FaceScores = Record<ExpressionLabel, number>;

export interface RankedMeme {
  meme: Meme;
  /** Overall fit, 0..1. */
  fit: number;
  /** The label part: sum over labels of faceScore * memeWeight. */
  labelFit: number;
  /** Cosine similarity of the two faces, or null when the meme has no fingerprint. */
  similarity: number | null;
  /** True when the fingerprint contributed to `fit`. */
  usedFingerprint: boolean;
}

/** fit = FINGERPRINT_SHARE * cosine + LABEL_SHARE * labelFit, for memes with a fingerprint. */
export const FINGERPRINT_SHARE = 0.6;
export const LABEL_SHARE = 0.4;
/** Memes without a fingerprint can only use the labels, so they count a little less: fit = labelFit * this. */
export const LABEL_ONLY_FACTOR = 0.9;
/** Memes whose fit is within this fraction of the best are treated as tied. */
export const TIE_MARGIN = 0.02;
/** How many of the best candidates the debug view lists. */
export const CANDIDATES_SHOWN = 5;

/** The label part of the fit: sum over labels of faceScore * memeWeight. */
export function labelFitOf(meme: Meme, faceScores: FaceScores): number {
  let fit = 0;
  for (const [label, weight] of Object.entries(meme.labels) as [ExpressionLabel, number][]) {
    fit += (faceScores[label] ?? 0) * weight;
  }
  return fit;
}

/**
 * Fit of a meme for a face. With a fingerprint: 0.6 * cosine(user face, meme face) + 0.4 * labelFit.
 * Without one: labelFit * 0.9.
 */
export function scoreMeme(meme: Meme, faceScores: FaceScores, userFace: BlendshapeVector): RankedMeme {
  const labelFit = labelFitOf(meme, faceScores);
  if (meme.blendshapes) {
    const similarity = cosine(userFace, meme.blendshapes);
    return { meme, fit: FINGERPRINT_SHARE * similarity + LABEL_SHARE * labelFit, labelFit, similarity, usedFingerprint: true };
  }
  return { meme, fit: labelFit * LABEL_ONLY_FACTOR, labelFit, similarity: null, usedFingerprint: false };
}

/** Every meme with its fit, best first. Equal fits go to the name alphabetically (deterministic). */
export function rankMemes(faceScores: FaceScores, userFace: BlendshapeVector, memes: Meme[]): RankedMeme[] {
  return memes.map((m) => scoreMeme(m, faceScores, userFace)).sort((a, b) => b.fit - a.fit || a.meme.name.localeCompare(b.meme.name));
}

/** Display score 60..95 from the fit (approximate, and labeled as such in the UI). */
export function displayScore(fit: number): number {
  return Math.round(Math.min(95, Math.max(60, 60 + fit * 35)));
}

/**
 * A stable number for a face: a 32-bit hash (FNV-1a) of its blendshape vector rounded to 0.1. Rounding keeps
 * tiny differences (the same photo, re-decoded) from changing it. Used only to break near-ties.
 */
export function faceHash(userFace: BlendshapeVector): number {
  const text = userFace.map((v) => Math.round(v * 10)).join(",");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface Match {
  /** The one meme to show. */
  winner: RankedMeme;
  /** Memes ranked best first. */
  ranked: RankedMeme[];
  /** The memes within TIE_MARGIN of the best fit (just the winner when there is no near-tie). */
  tied: RankedMeme[];
  /** The best few candidates for the debug view; always includes the winner. */
  candidates: RankedMeme[];
}

/**
 * The single best meme for a face: the highest fit. If several memes are within 2% of the top fit, the tie is
 * broken by a stable hash of the face (not by chance), so the same photo always gives the same meme.
 * Returns null when there are no memes.
 */
export function bestMatch(faceScores: FaceScores, userFace: BlendshapeVector, memes: Meme[]): Match | null {
  const ranked = rankMemes(faceScores, userFace, memes);
  if (ranked.length === 0) return null;

  const top = ranked[0].fit;
  // Sorted by id so the choice does not depend on the order of near-equal fits.
  const tied = ranked.filter((r) => r.fit >= top * (1 - TIE_MARGIN)).sort((a, b) => a.meme.id.localeCompare(b.meme.id));
  const winner = tied[faceHash(userFace) % tied.length];

  const candidates = ranked.slice(0, Math.max(CANDIDATES_SHOWN, ranked.indexOf(winner) + 1));
  return { winner, ranked, tied, candidates };
}
