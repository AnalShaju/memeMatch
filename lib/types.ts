export type ExpressionLabel = "happy" | "shocked" | "confused" | "smug" | "neutral" | "judging" | "cringe" | "tired" | "angry";

export interface MemeMatch {
  id: string;
  name: string;
  /** Same-origin URL (see lib/memeSrc.ts). The export fails on cross-origin images. */
  src: string;
  /** A fun title for whoever matches this meme, from data/meme-labels.json. Only shown by ?debug=1. */
  title?: string;
}

/** One candidate meme and its scores (for /result?debug=1). */
export interface Candidate {
  name: string;
  /** Cosine similarity of the two CLIP fingerprints. */
  similarity: number;
  /** The meme's "funny" value normalized to 0..1, or null when it has none. */
  funny: number | null;
  /** The score the winner is picked by. */
  final: number;
  isWinner: boolean;
}

export interface MatchResult {
  /** Object URL or data URL of the user's photo. Memory only: never persisted or uploaded. */
  photoUrl: string;
  /** The single best match. */
  match: MemeMatch;
  /** Matching details (used by /result?debug=1). Absent for demo data. */
  analysis?: {
    /** The best 5 memes. */
    top5: Candidate[];
    /** How many memes were within 0.005 of the top score (1 = no tie to break). */
    tied: number;
    /** How many memes were scored. */
    scored: number;
    /** The exact face crop CLIP saw (a small JPEG data URL, only with ?debug=1). */
    cropThumbnail?: string;
    /** What the face scanner was given (size, blank check, thumbnail with ?debug=1). */
    canvasReport: import("@/lib/face").CanvasReport;
    timings: {
      /** Time the CLIP model took to load. */
      modelLoadMs: number;
      detectMs: number;
      embedMs: number;
      /** Scoring every meme. */
      matchMs: number;
    };
  };
  source?: { reason: string };
}
