import { CLIP_SIZE } from "@/lib/clipCrop";
import { CLIP, HOSTING, hubUrl, WEIGHTS_FILE } from "@/lib/clipConfig";

/*
 * The image model (lib/clipConfig.ts), image side only. Used by the browser worker (lib/clip.worker.ts) and by the
 * fingerprint script (scripts/build-clip.ts), so both make the same numbers. The onnx runtime (wasm) is always
 * served from this site; the model weights come from the Hugging Face hub or, with NEXT_PUBLIC_CLIP_HOSTING=self,
 * from public/models. No DOM in here, so it also runs inside a worker.
 */

/** RGBA pixels of a CLIP_SIZE square -> the model's input: planar RGB floats, rescaled to 0..1 and normalized. */
export function pixelsToInput(rgba: Uint8ClampedArray): Float32Array {
  const n = CLIP_SIZE * CLIP_SIZE;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - CLIP.mean[c]) / CLIP.std[c];
  }
  return out;
}

/** Scales a vector to length 1. */
export function normalize(v: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const len = Math.sqrt(sum) || 1;
  return Array.from({ length: v.length }, (_, i) => v[i] / len);
}

export type Embedder = (rgba: Uint8ClampedArray) => Promise<number[]>;

/** Download progress over all the model's files: `loaded` and `total` are bytes. Only sent for files that are actually downloaded. */
export interface DownloadProgress {
  loaded: number;
  total: number;
}

/** Loads the model once and returns a function: CLIP_SIZE x CLIP_SIZE RGBA pixels in, a fingerprint of length 1 out. */
export async function loadEmbedder(base: string, onProgress?: (p: DownloadProgress) => void): Promise<Embedder> {
  const { env, CLIPVisionModelWithProjection, Tensor } = await import("@huggingface/transformers");
  env.allowRemoteModels = HOSTING === "hub";
  env.allowLocalModels = HOSTING === "self";
  env.localModelPath = `${base}/models/`;
  env.useBrowserCache = true; // the Cache API keeps the weights after the first visit (a repeat visit downloads nothing)
  const wasm = env.backends.onnx.wasm!;
  wasm.wasmPaths = { mjs: `${base}/models/ort/ort-wasm-simd-threaded.mjs`, wasm: `${base}/models/ort/ort-wasm-simd-threaded.wasm` };
  wasm.numThreads = 1; // multi-threading needs cross-origin isolation, which this site does not use

  // Are the weights already in the Cache API? The library reports "progress" for cache reads too, so ask the cache
  // ourselves: progress is only reported when bytes really come over the network (the first visit).
  const weightsUrl = HOSTING === "hub" ? hubUrl(WEIGHTS_FILE) : `${base}/models/${CLIP.model}/${WEIGHTS_FILE}`;
  const cached = typeof caches !== "undefined" && (await caches.open(env.cacheKey).then((c) => c.match(weightsUrl), () => undefined)) !== undefined;

  // One bar for all files: add up the bytes of every file that reports a size.
  const files = new Map<string, DownloadProgress>();
  const model = await CLIPVisionModelWithProjection.from_pretrained(CLIP.model, {
    revision: CLIP.revision,
    dtype: CLIP.dtype,
    device: "wasm",
    progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (cached || e.status !== "progress" || !e.file || !e.total) return;
      files.set(e.file, { loaded: e.loaded ?? 0, total: e.total });
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      // Wait for the big weights file: the small config files finish at once and would show a bogus 99%.
      if (Math.max(...[...files.values()].map((f) => f.total)) > 1024 * 1024) onProgress?.({ loaded, total });
    },
  });
  return async (rgba) => {
    const input = new Tensor("float32", pixelsToInput(rgba), [1, 3, CLIP_SIZE, CLIP_SIZE]);
    const { image_embeds } = await model({ pixel_values: input });
    return normalize(image_embeds.data as Float32Array);
  };
}
