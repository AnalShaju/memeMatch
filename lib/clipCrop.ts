import type { FaceLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { CLIP } from "@/lib/clipConfig";

/*
 * The face crop, shared by the browser (lib/clip.ts) and the fingerprint script (scripts/build-clip.ts), so a
 * meme and a user's photo are cropped by exactly the same code. DOM only (canvas); no model in here.
 */

/** The model's input size (see lib/clipConfig.ts). */
export const CLIP_SIZE = CLIP.size;
/** The face box grows by this fraction of its size on every side, so hair and chin are inside the crop. */
export const FACE_PADDING = 0.35;
/** Photos are scaled down to at most this many pixels on the long side before the face is looked for. */
export const MAX_SIDE = 1024;
/** A face narrower than this fraction of the image is too small to be the subject. */
export const MIN_FACE_WIDTH = 0.12;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The bounding box of one face's landmarks, in pixels. */
function landmarkBounds(landmarks: NormalizedLandmark[], width: number, height: number): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of landmarks) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX * width, y: minY * height, width: (maxX - minX) * width, height: (maxY - minY) * height };
}

/** A square of `side` pixels around (cx, cy), kept inside the image (so it may be shifted, never cut off). */
function squareAround(cx: number, cy: number, side: number, width: number, height: number): Box {
  const s = Math.min(side, width, height);
  const x = Math.min(Math.max(cx - s / 2, 0), width - s);
  const y = Math.min(Math.max(cy - s / 2, 0), height - s);
  return { x, y, width: s, height: s };
}

/** The square crop for a face: its landmark box grown by FACE_PADDING on each side. */
export function faceCropBox(landmarks: NormalizedLandmark[], width: number, height: number): Box & { faceWidth: number } {
  const b = landmarkBounds(landmarks, width, height);
  const side = Math.max(b.width, b.height) * (1 + 2 * FACE_PADDING);
  return { ...squareAround(b.x + b.width / 2, b.y + b.height / 2, side, width, height), faceWidth: b.width / width };
}

/** The largest centred square of the whole image (used when there is no clear face). */
export function centerSquareBox(width: number, height: number): Box {
  return squareAround(width / 2, height / 2, Math.min(width, height), width, height);
}

/** Decodes an image blob (honouring EXIF orientation) into a canvas of at most MAX_SIDE pixels. */
export async function blobToCanvas(blob: Blob): Promise<{ canvas: HTMLCanvasElement; bitmap: { width: number; height: number } }> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { canvas, bitmap: { width: bitmap.width, height: bitmap.height } };
  } finally {
    bitmap.close();
  }
}

/** Crops `box` out of the canvas and scales it to CLIP_SIZE x CLIP_SIZE. */
export function cropToClipSize(source: HTMLCanvasElement, box: Box): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = out.height = CLIP_SIZE;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, CLIP_SIZE, CLIP_SIZE);
  return out;
}

/** Every face MediaPipe finds, as crop boxes (up to the landmarker's numFaces), largest first. */
export function faceBoxes(landmarker: FaceLandmarker, canvas: HTMLCanvasElement): (Box & { faceWidth: number })[] {
  return landmarker
    .detect(canvas)
    .faceLandmarks.map((l) => faceCropBox(l, canvas.width, canvas.height))
    .sort((a, b) => b.faceWidth - a.faceWidth);
}

/** True when a face is big enough to be the subject of the picture. */
export const isClearFace = (box: { faceWidth: number }): boolean => box.faceWidth >= MIN_FACE_WIDTH;

/**
 * For memes: exactly one clear face, or null (no face, several faces, or one that is too small), in which case
 * the caller falls back to the centre square of the whole image.
 */
export function singleFaceBox(landmarker: FaceLandmarker, canvas: HTMLCanvasElement): (Box & { faceWidth: number }) | null {
  const boxes = faceBoxes(landmarker, canvas);
  return boxes.length === 1 && isClearFace(boxes[0]) ? boxes[0] : null;
}

/** The pixels (RGBA) of a CLIP-sized canvas. */
export function pixelsOf(canvas: HTMLCanvasElement): Uint8ClampedArray {
  return canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data;
}
