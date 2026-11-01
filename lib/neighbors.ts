import type { ExpressionLabel } from "./types";

/** Nearest labels to borrow memes from when a label has too few (used by scripts/build-labels.ts and lib/match.ts). */
export const NEIGHBORS: Record<ExpressionLabel, ExpressionLabel[]> = {
  smug: ["judging"],
  judging: ["smug", "angry"],
  tired: ["neutral"],
  neutral: ["tired"],
  cringe: ["confused"],
  confused: ["cringe"],
  angry: ["judging"],
  // Not in the original list of pairs; added so every label has a fallback.
  shocked: ["confused"],
  happy: ["smug"],
};
