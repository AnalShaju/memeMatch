import type { ExpressionLabel } from "@/lib/types";

export class MemesLoadError extends Error {
  constructor(cause?: unknown) {
    super("The meme list could not be loaded.", { cause });
    this.name = "MemesLoadError";
  }
}

export interface Meme {
  id: string;
  name: string;
  /** Imgflip image URL. Show it through memeSrc() so it is served same-origin. */
  url: string;
  /** Primary label. */
  label: ExpressionLabel;
  /** Weight per label (primary 1.0, up to 2 secondaries 0.3 to 0.6). */
  labels: Partial<Record<ExpressionLabel, number>>;
}

let memes: Promise<Meme[]> | null = null;

/** Fetches /api/memes once per session (memoized). A failed load can be retried. Sends no photo, no body. */
export function loadMemes(): Promise<Meme[]> {
  if (!memes) {
    memes = fetch("/api/memes")
      .then((res) => {
        if (!res.ok) throw new Error(`/api/memes responded ${res.status}`);
        return res.json() as Promise<(Omit<Meme, "labels"> & { labels?: Meme["labels"] })[]>;
      })
      .then((list) => {
        if (!Array.isArray(list) || list.length === 0) throw new Error("/api/memes returned no memes");
        // Older snapshots had no weights: treat the primary label as the only one.
        return list.map((m) => ({ ...m, labels: m.labels ?? { [m.label]: 1 } }));
      })
      .catch((err) => {
        memes = null;
        throw new MemesLoadError(err);
      });
  }
  return memes;
}

export async function getMemesByLabel(label: ExpressionLabel): Promise<Meme[]> {
  return (await loadMemes()).filter((m) => m.label === label);
}
