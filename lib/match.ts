import type { MatchResult } from "@/lib/types";
import { LABELS } from "@/lib/titles";
import { PLACEHOLDER_MEMES } from "@/lib/placeholderMemes";

/** How long the mock "analysis" takes. The loading screen's progress bar fills over this time. */
export const MATCH_DELAY_MS = 3000;

/**
 * TODO: replace with MediaPipe expression analysis + memes.json filter
 *
 * MOCK: waits, then returns a random label and 3 random placeholder memes with
 * descending made-up scores. The photo is not read or sent anywhere.
 */
export async function findMatch(photoUrl: string): Promise<MatchResult> {
  await new Promise((resolve) => setTimeout(resolve, MATCH_DELAY_MS));

  const label = LABELS[Math.floor(Math.random() * LABELS.length)];
  const memes = [...PLACEHOLDER_MEMES].sort(() => Math.random() - 0.5).slice(0, 3);
  const top = 0.8 + Math.random() * 0.15;
  const matches = memes.map((m, i) => ({ ...m, score: top - i * (0.08 + Math.random() * 0.08) }));

  return { photoUrl, label, matches };
}
