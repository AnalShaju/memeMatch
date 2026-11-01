export type ExpressionLabel =
  | "happy"
  | "shocked"
  | "confused"
  | "smug"
  | "neutral"
  | "judging"
  | "cringe"
  | "tired"
  | "angry";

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
  /** Expression analysis details (used by /result?debug=1). Absent for demo data. */
  analysis?: {
    confidence: number;
    top5: { name: string; score: number }[];
    /** A score for every label, each 0..1, summing to 1. */
    scores: Record<ExpressionLabel, number>;
    inputs: Record<string, number>;
  };
}
