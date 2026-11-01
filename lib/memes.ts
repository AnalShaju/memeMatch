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
  /** The meme face's 35 expressive blendshapes (lib/blendshapes.ts order), or null when it has no single clear face. */
  blendshapes: number[] | null;
  /** Short witty caption (8 words at most). */
  blurb?: string;
  /** A fun title for whoever matches this meme. */
  title?: string;
}

export interface MemeList {
  memes: Meme[];
  /** "live": fresh Imgflip urls. "snapshot": the saved list (Imgflip was unavailable). */
  source: "live" | "snapshot";
  /** Why the snapshot was used, as reported by the server. */
  reason?: string;
}

let memeList: Promise<MemeList> | null = null;

/** Fetches /api/memes once per session (memoized). A failed load can be retried. Sends no photo, no body. */
export function loadMemeList(): Promise<MemeList> {
  if (!memeList) {
    memeList = fetch("/api/memes")
      .then(async (res) => {
        if (!res.ok) throw new Error(`/api/memes responded ${res.status}`);
        const list = (await res.json()) as (Omit<Meme, "labels" | "blendshapes"> & { labels?: Meme["labels"]; blendshapes?: Meme["blendshapes"] })[];
        if (!Array.isArray(list) || list.length === 0) throw new Error("/api/memes returned no memes");

        const source = res.headers.get("x-memes-source") === "snapshot" ? "snapshot" : "live";
        const reason = res.headers.get("x-memes-reason") ?? undefined;
        if (source === "snapshot") {
          console.warn(`[MemeMatch] memes: using the saved SNAPSHOT, not live Imgflip data. Reason: ${reason ?? "unknown"}`);
        }
        // Older snapshots had no weights: treat the primary label as the only one.
        const memes = list.map((m) => ({ ...m, labels: m.labels ?? { [m.label]: 1 }, blendshapes: m.blendshapes ?? null }));
        return { memes, source, reason } satisfies MemeList;
      })
      .catch((err) => {
        memeList = null;
        throw new MemesLoadError(err);
      });
  }
  return memeList;
}

export async function loadMemes(): Promise<Meme[]> {
  return (await loadMemeList()).memes;
}

export async function getMemesByLabel(label: ExpressionLabel): Promise<Meme[]> {
  return (await loadMemes()).filter((m) => m.label === label);
}
