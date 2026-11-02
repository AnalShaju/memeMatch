import type { FaceLandmarker } from "@mediapipe/tasks-vision";

/*
 * Browser-only face finding with MediaPipe Face Landmarker. It only finds WHERE the face is (a box);
 * what the face looks like is CLIP's job (lib/clip.ts). The photo is read from its object URL, drawn to a
 * canvas and looked at in this tab. It is never uploaded anywhere. Wasm and model are self-hosted in /public/mediapipe.
 */

export class NoFaceError extends Error {
  constructor() {
    super("No face found in the photo.");
    this.name = "NoFaceError";
  }
}

export class ModelLoadError extends Error {
  constructor(cause?: unknown) {
    super("The face scanner could not be loaded.", { cause });
    this.name = "ModelLoadError";
  }
}

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/mediapipe/face_landmarker.task";

let landmarker: Promise<FaceLandmarker> | null = null;

/** Lazy singleton: the model is created once and reused. A failed load can be retried. */
export function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarker) {
    landmarker = (async () => {
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
        return await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
          outputFaceBlendshapes: false,
          runningMode: "IMAGE",
          numFaces: 3, // up to 3, so a meme with several faces is seen as such and a group photo picks the biggest
        });
      } catch (err) {
        landmarker = null;
        throw new ModelLoadError(err);
      }
    })();
  }
  return landmarker;
}

/** True when the browser asks us to save data: nothing is fetched speculatively then. */
export function saveDataOn(): boolean {
  const connection = typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection : undefined;
  return Boolean(connection?.saveData);
}

/** Start loading the face scanner early (e.g. as soon as a photo is chosen). Errors surface later, when the match runs. */
export function preloadFaceLandmarker(): void {
  // The scanner is about 40 MB (wasm + model). With Data Saver on it still loads when the match actually runs, just later.
  if (saveDataOn()) return;
  getFaceLandmarker().catch(() => {});
}

/* ------------------------------ debug ------------------------------ */

/** What the face scanner was given, shown by /result?debug=1. */
export interface CanvasReport {
  /** Which kind of address the photo has (the object URL itself is not shown). */
  photoUrl: string;
  bitmapWidth: number;
  bitmapHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  /** Standard deviation of the luminance over a sample of pixels. Near 0 means the canvas is blank. */
  luminanceStdDev: number;
  blank: boolean;
  /** A small JPEG data URL of the exact canvas (kept in memory, only produced when ?debug=1). */
  thumbnail?: string;
}

export function wantsDebug(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1";
}

/** A small JPEG data URL of a canvas, only made when ?debug=1 is in the address. */
export function thumbnailOf(canvas: HTMLCanvasElement, maxSide = 200): string | undefined {
  if (!wantsDebug()) return undefined;
  const t = document.createElement("canvas");
  const k = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  t.width = Math.max(1, Math.round(canvas.width * k));
  t.height = Math.max(1, Math.round(canvas.height * k));
  t.getContext("2d")!.drawImage(canvas, 0, 0, t.width, t.height);
  return t.toDataURL("image/jpeg", 0.8);
}

/** Checks that a canvas actually holds a picture, and (with debug on) makes a thumbnail of it. */
export function reportCanvas(canvas: HTMLCanvasElement, photoUrl: string, bitmap: { width: number; height: number }): CanvasReport {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 32;
  const ctx = probe.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, 32, 32);
  const px = ctx.getImageData(0, 0, 32, 32).data;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < px.length; i += 4) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    sum += l;
    sumSq += l * l;
  }
  const n = px.length / 4;
  const luminanceStdDev = Math.sqrt(Math.max(0, sumSq / n - (sum / n) ** 2));
  return {
    photoUrl: photoUrl.startsWith("blob:") ? "blob:(object URL)" : photoUrl.slice(0, 30),
    bitmapWidth: bitmap.width,
    bitmapHeight: bitmap.height,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    luminanceStdDev,
    blank: luminanceStdDev < 2,
    thumbnail: thumbnailOf(canvas),
  };
}
