import type { MatchResult } from "@/lib/types";
import { PLACEHOLDER_MEMES } from "@/lib/placeholderMemes";

/** Flat lavender tile with a simple silhouette, used as the photo in /result?demo=1. */
const PHOTO_TILE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="#E9D5FF"/><circle cx="200" cy="200" r="86" fill="#111"/><path d="M40 500c0-110 70-170 160-170s160 60 160 170z" fill="#111"/></svg>',
)}`;

/** Deterministic result for /result?demo=1 (skips the loading screen). */
export const DEMO_RESULT: MatchResult = {
  photoUrl: PHOTO_TILE,
  label: "smug",
  matches: PLACEHOLDER_MEMES.slice(0, 3).map((m, i) => ({ ...m, score: [0.87, 0.72, 0.64][i] })),
};
