import labels from "@/data/meme-labels.json";

export class MemesLoadError extends Error {
  constructor(cause?: unknown) {
    super("The meme list could not be loaded.", { cause });
    this.name = "MemesLoadError";
  }
}

/** One row of public/models/meme-embeddings.json (made by `npm run clip`). */
export interface MemeEmbedding {
  id: string;
  name: string;
  /** Imgflip image URL. Show it through memeSrc() so it is served same-origin. */
  url: string;
  /** False when no single clear face was found and the centre of the image was fingerprinted instead. */
  faceFound: boolean;
  /** 512 numbers, length 1. */
  embedding: number[];
}

/** A meme with the optional extras from data/meme-labels.json. */
export interface Meme extends MemeEmbedding {
  title?: string;
  /** From the old label data, shown by ?debug=1 only. */
  label?: string;
  /** Optional 0..10 funniness rating. When present it adds a little to the score (see lib/rank.ts). */
  funny?: number;
}

const EXTRAS = new Map((labels as unknown as { id: string; title?: string; label?: string; funny?: number }[]).map((m) => [m.id, m]));

/** Rows that really have a fingerprint (anything else is ignored). */
export function withEmbedding(list: unknown): MemeEmbedding[] {
  if (!Array.isArray(list)) return [];
  return list.filter((m): m is MemeEmbedding => Array.isArray(m?.embedding) && m.embedding.length > 0 && typeof m.url === "string");
}

let memeList: Promise<Meme[]> | null = null;

/** Fetches the fingerprints once per session (memoized). A failed load can be retried. A static file: no photo, no body. */
export function loadMemes(): Promise<Meme[]> {
  if (!memeList) {
    memeList = fetch("/models/meme-embeddings.json")
      .then(async (res) => {
        if (!res.ok) throw new Error(`/models/meme-embeddings.json responded ${res.status}`);
        const memes = withEmbedding(await res.json()).map((m): Meme => {
          const extra = EXTRAS.get(m.id);
          return { ...m, ...(extra?.title ? { title: extra.title } : {}), ...(extra?.label ? { label: extra.label } : {}), ...(typeof extra?.funny === "number" ? { funny: extra.funny } : {}) };
        });
        if (memes.length === 0) throw new Error("meme-embeddings.json has no memes");
        return memes;
      })
      .catch((err) => {
        memeList = null;
        throw new MemesLoadError(err);
      });
  }
  return memeList;
}
