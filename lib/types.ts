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
  /** A fun title for whoever matches this meme (the card shows it instead of the expression title). */
  title?: string;
  /** Short witty caption. */
  blurb?: string;
  /** True when the face fingerprint (not only the labels) was used to score this meme. */
  usedFingerprint?: boolean;
}

/** One candidate meme and how well it fit the face (for /result?debug=1). */
export interface Candidate {
  name: string;
  fit: number;
  labelFit: number;
  /** Cosine similarity of the two faces, or null for a meme with no fingerprint. */
  similarity: number | null;
  usedFingerprint: boolean;
  isWinner: boolean;
}

/** How a result was produced. Shown by /result?debug=1 so a fallback can never hide. */
export interface MatchSource {
  /** "mediapipe": real face analysis. "fallback": fixed data (only the /result?demo=1 page). */
  face: "mediapipe" | "fallback";
  /** "live": fresh Imgflip urls. "snapshot": data/meme-labels.json with saved urls. "placeholder": local sticker files (demo only). */
  memes: "live" | "snapshot" | "placeholder";
  /** Why a fallback was used, when one was. */
  reason?: string;
}

export interface MatchResult {
  /** Object URL or data URL of the user's photo. Memory only: never persisted or uploaded. */
  photoUrl: string;
  label: ExpressionLabel;
  /** The single best match. */
  match: MemeMatch;
  /** A title for the result: the meme's own, or the one for the detected expression. Not shown in the UI right now (only in ?debug=1). */
  title: string;
  /** "Why: worried brows + dropped jaw = Futurama Fry energy". Not shown in the UI right now (only in ?debug=1). */
  why: string;
  source?: MatchSource;
  /** Friendly phrases for the user's strongest expressions (up to 2), for the "Why" line. */
  traits?: string[];
  /** Expression analysis details (used by /result?debug=1). Absent for demo data. */
  analysis?: {
    confidence: number;
    top5: { name: string; score: number }[];
    /** A score for every label, each 0..1, summing to 1. */
    scores: Record<ExpressionLabel, number>;
    inputs: Record<string, number>;
    /** The user's 35 expressive blendshapes (memory only). */
    blendshapes: number[];
    /** The best few candidates and how well each fit, so /result?debug=1 can show why the winner won. */
    candidates: Candidate[];
    /** How many memes were within 2% of the top fit (1 = no tie to break). */
    tied: number;
  };
}
