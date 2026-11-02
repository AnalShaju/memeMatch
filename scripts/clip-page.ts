/*
 * The code that runs INSIDE headless Chromium for scripts/build-clip.ts. It is bundled with esbuild and uses the
 * very same modules as the browser app (lib/face, lib/clipCrop, lib/clipModel), so a meme and a user's photo
 * are looked at, cropped and fingerprinted by identical code and the same model files.
 */
import { blobToCanvas, centerSquareBox, cropToClipSize, pixelsOf, singleFaceBox } from "../lib/clipCrop";
import { loadEmbedder } from "../lib/clipModel";
import type { Embedder } from "../lib/clipModel";
import { getFaceLandmarker } from "../lib/face";

export interface PageResult {
  id: string;
  ok: boolean;
  faceFound: boolean;
  embedding: number[] | null;
  note: string;
}

let embedder: Promise<Embedder> | null = null;

/** Fingerprints one downloaded meme image (same-origin path) and reports whether a single clear face was found. */
async function fingerprint(id: string, path: string): Promise<PageResult> {
  try {
    const res = await fetch(path);
    if (!res.ok) return { id, ok: false, faceFound: false, embedding: null, note: `image HTTP ${res.status}` };
    const { canvas } = await blobToCanvas(await res.blob());
    const landmarker = await getFaceLandmarker();
    const face = singleFaceBox(landmarker, canvas);
    // No single clear face (animals, cartoons, text): the centre square of the whole image instead.
    const crop = cropToClipSize(canvas, face ?? centerSquareBox(canvas.width, canvas.height));
    const embed = await (embedder ??= loadEmbedder(location.origin));
    return { id, ok: true, faceFound: face !== null, embedding: await embed(pixelsOf(crop)), note: "" };
  } catch (err) {
    return { id, ok: false, faceFound: false, embedding: null, note: String(err instanceof Error ? err.stack || err.message : err) };
  }
}

(window as unknown as { fingerprint: typeof fingerprint }).fingerprint = fingerprint;
(window as unknown as { ready: boolean }).ready = true;
