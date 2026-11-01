export type ExpressionLabel =
  | "happy"
  | "shocked"
  | "confused"
  | "smug"
  | "neutral"
  | "judging"
  | "cringe"
  | "tired";

export interface MemeMatch {
  id: string;
  name: string;
  /** Same-origin URL (see lib/memeSrc.ts). The export fails on cross-origin images. */
  src: string;
  label: ExpressionLabel;
  /** Approximate vibe match from 0 to 1. Shown as a whole percent, just for fun. */
  score: number;
}

export interface MatchResult {
  /** Object URL or data URL of the user's photo. Memory only: never persisted or uploaded. */
  photoUrl: string;
  label: ExpressionLabel;
  /** Top 3, sorted by score (highest first). */
  matches: MemeMatch[];
}
