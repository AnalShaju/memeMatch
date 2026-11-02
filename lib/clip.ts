import { blobToCanvas, cropToClipSize, faceBoxes, isClearFace, pixelsOf } from "@/lib/clipCrop";
import { getFaceLandmarker, ModelLoadError, NoFaceError, reportCanvas, saveDataOn, thumbnailOf } from "@/lib/face";
import type { CanvasReport } from "@/lib/face";
import { withStage } from "@/lib/stages";
import type { DownloadProgress } from "@/lib/clipModel";

/*
 * The user's face as 512 numbers (a CLIP "fingerprint" of length 1), made entirely in this tab:
 *   photo -> MediaPipe finds the face box -> square crop with 35% padding at the model's input size -> CLIP in a Web Worker.
 * The photo is never uploaded. The crop pixels go to the worker with postMessage, which stays in the browser.
 */

export { ModelLoadError, NoFaceError };

export interface FaceEmbedding {
  embedding: number[];
  /** The face crop as a small JPEG data URL (only with ?debug=1). */
  cropThumbnail?: string;
  canvasReport: CanvasReport;
  timings: {
    /** How long the CLIP model took to load (0 if it was already loaded when the match started). */
    modelLoadMs: number;
    /** MediaPipe: decode + find the face. */
    detectMs: number;
    /** CLIP on the face crop. */
    embedMs: number;
  };
}

/* ------------------------------ download progress ------------------------------ */

/**
 * Real download progress of the model files, for the loading screen. It only ever becomes active when bytes are
 * really coming over the network (the first visit): on a repeat visit the files come from the browser's cache,
 * no progress is reported and the loading screen shows nothing extra.
 */
export interface ClipDownload {
  active: boolean;
  loaded: number;
  total: number;
}
const NO_DOWNLOAD: ClipDownload = { active: false, loaded: 0, total: 0 };
let download = NO_DOWNLOAD;
const listeners = new Set<() => void>();

function setDownload(next: ClipDownload): void {
  download = next;
  listeners.forEach((l) => l());
}
export const getClipDownload = (): ClipDownload => download;
export const getServerClipDownload = (): ClipDownload => NO_DOWNLOAD;
/** For useSyncExternalStore. Also fires on every progress step, which the match timeout uses as a sign of life. */
export function subscribeClipDownload(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/* ------------------------------ worker ------------------------------ */

type Reply = { id: number; ok: true; embedding?: number[] } | { id: number; ok: false; error: string };
type Message = Reply | { progress: DownloadProgress; id?: undefined };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: Reply & { ok: true }) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./clip.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Message>) => {
      if ("progress" in e.data && e.data.progress) return void setDownload({ active: true, ...e.data.progress });
      const p = pending.get(e.data.id!);
      if (!p) return;
      pending.delete(e.data.id!);
      if ("ok" in e.data && e.data.ok) p.resolve(e.data);
      else p.reject(new Error((e.data as { error: string }).error));
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(`CLIP worker crashed: ${e.message}`));
      pending.clear();
      worker?.terminate();
      worker = null;
      loaded = null;
    };
  }
  return worker;
}

function call(type: "load" | "embed", pixels?: Uint8ClampedArray): Promise<Reply & { ok: true }> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, type, pixels }, pixels ? [pixels.buffer] : []);
  });
}

/* ------------------------------ model (singleton) ------------------------------ */

let loaded: Promise<number> | null = null;
/** How long the model took to load, once it has. */
let loadMs = 0;

/** Loads CLIP once (a failed load can be retried). Resolves with how long the load took. */
function getClip(): Promise<number> {
  if (!loaded) {
    const started = performance.now();
    loaded = call("load").then(
      () => {
        setDownload(NO_DOWNLOAD);
        return (loadMs = Math.round(performance.now() - started));
      },
      (err) => {
        loaded = null;
        setDownload(NO_DOWNLOAD);
        throw new ModelLoadError(err);
      },
    );
  }
  return loaded;
}

/** Start loading CLIP early (as soon as a photo is picked). Skipped with Data Saver on; it then loads when the match runs. */
export function preloadClip(): void {
  if (saveDataOn()) return;
  getClip().catch(() => {});
}

/* ------------------------------ the user's face ------------------------------ */

export async function embedPhoto(photoUrl: string): Promise<FaceEmbedding> {
  const wasLoaded = loaded !== null;
  // Both models are loaded here. They started loading when the photo was picked, so this is usually instant.
  const [landmarker] = await withStage("loading model", () => Promise.all([getFaceLandmarker(), getClip()]));

  return withStage("reading face", async () => {
    const t0 = performance.now();
    const { canvas, bitmap } = await blobToCanvas(await (await fetch(photoUrl)).blob());
    const canvasReport = reportCanvas(canvas, photoUrl, bitmap);
    // Exactly the crop the meme fingerprints were made with: the biggest face, 35% padding, square, model input size.
    const [face] = faceBoxes(landmarker, canvas);
    if (!face || !isClearFace(face)) throw new NoFaceError();
    const crop = cropToClipSize(canvas, face);
    const detectMs = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const { embedding } = await call("embed", pixelsOf(crop));
    if (!embedding) throw new Error("CLIP returned no embedding");
    return {
      embedding,
      cropThumbnail: thumbnailOf(crop, crop.width),
      canvasReport,
      timings: { modelLoadMs: wasLoaded ? 0 : loadMs, detectMs, embedMs: Math.round(performance.now() - t1) },
    };
  });
}

/** How long the model took to load (for the debug box, even when the load finished before the match started). */
export function clipLoadMs(): number {
  return loadMs;
}
