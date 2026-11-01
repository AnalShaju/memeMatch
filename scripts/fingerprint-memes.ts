/**
 * Fingerprints meme images: runs MediaPipe FaceLandmarker (IMAGE mode, blendshapes on) over each one
 * inside headless Chrome, since tasks-vision needs a browser. Called by build-labels.ts.
 *
 * Needs the app running (it uses the app's own /api/meme-image proxy and the self-hosted MediaPipe files
 * so everything is same-origin):  npm run build && npx next start -p 3123
 *
 * Only MEME images are processed here. A user's photo never goes through any of this.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { EXPRESSIVE_BLENDSHAPES } from "../lib/blendshapes";

export interface MemeToFingerprint {
  id: string;
  name: string;
  url: string;
}

export interface Fingerprint {
  id: string;
  /** The image loaded through the proxy and is a real image. */
  imageOk: boolean;
  /** How many faces MediaPipe found. */
  faces: number;
  /** Width of the face as a fraction of the image width (0 if not exactly one face). */
  faceWidth: number;
  /** The 35 expressive blendshapes rounded to 2 decimals, or null when there is no single clear face. */
  blendshapes: number[] | null;
  note: string;
}

/** A face narrower than this fraction of the image is too small to read an expression from. */
const MIN_FACE_WIDTH = 0.12;

/**
 * The code that runs INSIDE the page. It is a string on purpose: tsx adds helper functions to compiled
 * TypeScript that do not exist in the browser. numFaces is 3 so that images with several faces are seen as such.
 */
const PAGE_SCRIPT = `async ({ bundle, names, memes }) => {
  const mod = await import(URL.createObjectURL(new Blob([bundle], { type: "text/javascript" })));
  const fileset = await mod.FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const landmarker = await mod.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: "/mediapipe/face_landmarker.task", delegate: "CPU" },
    outputFaceBlendshapes: true,
    runningMode: "IMAGE",
    numFaces: 3,
  });
  const out = [];
  for (const m of memes) {
    const r = { id: m.id, imageOk: false, faces: 0, faceWidth: 0, blendshapes: null, note: "" };
    try {
      const res = await fetch("/api/meme-image?url=" + encodeURIComponent(m.url));
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !type.startsWith("image/")) {
        r.note = "image request failed: HTTP " + res.status;
        out.push(r);
        continue;
      }
      const blob = await res.blob();
      r.imageOk = blob.size > 1024;
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const det = landmarker.detect(canvas);
      r.faces = det.faceLandmarks.length;
      if (r.faces === 1) {
        const xs = det.faceLandmarks[0].map((p) => p.x);
        r.faceWidth = Math.max(...xs) - Math.min(...xs);
        const shapes = {};
        for (const c of det.faceBlendshapes[0].categories) shapes[c.categoryName] = c.score;
        r.blendshapes = names.map((n) => Math.round((shapes[n] || 0) * 100) / 100);
      }
    } catch (e) {
      r.note = String(e);
    }
    out.push(r);
  }
  return out;
}`;

export async function fingerprintMemes(memes: MemeToFingerprint[], baseUrl: string): Promise<Fingerprint[]> {
  const bundle = fs.readFileSync(path.join(__dirname, "..", "node_modules", "@mediapipe", "tasks-vision", "vision_bundle.mjs"), "utf8");

  const up = await fetch(`${baseUrl}/api/health`).then((r) => r.status > 0, () => false);
  if (!up) throw new Error(`The app is not running at ${baseUrl}. Start it first: npm run build && npx next start -p 3123 (or pass BASE_URL).`);

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await (await browser.newContext()).newPage();
    // Any same-origin page will do; this one is a plain text file, so nothing else loads.
    await page.goto(`${baseUrl}/mediapipe/README.md`);
    // Playwright ignores the argument when it is given a string, so the string is turned into a function inside the page.
    const raw = (await page.evaluate(([code, arg]) => new Function("return " + code)()(arg), [
      PAGE_SCRIPT,
      { bundle, names: [...EXPRESSIVE_BLENDSHAPES], memes },
    ])) as Fingerprint[];
    return raw.map((r) => {
      if (r.blendshapes && r.faceWidth < MIN_FACE_WIDTH) {
        return { ...r, blendshapes: null, note: `face too small (${Math.round(r.faceWidth * 100)}% of the width)` };
      }
      if (!r.blendshapes && !r.note) {
        return { ...r, note: r.faces === 0 ? "no face" : `${r.faces} faces` };
      }
      return r;
    });
  } finally {
    await browser.close();
  }
}
