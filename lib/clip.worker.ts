/// <reference lib="webworker" />
import { loadEmbedder } from "@/lib/clipModel";
import type { Embedder } from "@/lib/clipModel";

/** Runs the image model off the main thread so the page does not freeze. Messages: "load" once, then "embed" with RGBA pixels. */
let embedder: Promise<Embedder> | null = null;

const load = () =>
  (embedder ??= loadEmbedder(self.location.origin, (p) => self.postMessage({ progress: p })));

self.onmessage = async (e: MessageEvent<{ id: number; type: "load" | "embed"; pixels?: Uint8ClampedArray }>) => {
  const { id, type, pixels } = e.data;
  try {
    if (type === "load") {
      await load();
      self.postMessage({ id, ok: true });
    } else {
      const embed = await load();
      self.postMessage({ id, ok: true, embedding: await embed(pixels!) });
    }
  } catch (err) {
    embedder = null; // a failed load can be retried
    self.postMessage({ id, ok: false, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) });
  }
};
