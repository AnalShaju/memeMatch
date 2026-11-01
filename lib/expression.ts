import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { toVector } from "@/lib/blendshapes";
import type { BlendshapeVector } from "@/lib/blendshapes";
import { withStage } from "@/lib/stages";
import type { ExpressionLabel } from "@/lib/types";

/*
 * Browser-only expression analysis with MediaPipe Face Landmarker.
 * The photo is read from its object URL, drawn to a canvas and analysed in this
 * tab. It is never uploaded anywhere. Wasm and model are self-hosted in /public/mediapipe.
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

export interface ExpressionResult {
  label: ExpressionLabel;
  /** The top label's score (0..1). */
  confidence: number;
  /** Strongest blendshapes in the photo, for debugging. */
  top5: { name: string; score: number }[];
  /** A score for every label, each 0..1, summing to 1. `label` is the top one. */
  scores: Record<ExpressionLabel, number>;
  /** The blendshapes the rules read (left/right averaged), for debugging and tuning. */
  inputs: Record<string, number>;
  /** The face as the 35 expressive blendshapes (see lib/blendshapes.ts). Stays in memory; compared with each meme's fingerprint. */
  blendshapes: BlendshapeVector;
}

/** Blendshapes the rules look at, shown by /result?debug=1. */
export function ruleInputs(s: Record<string, number>): Record<string, number> {
  const g = (n: string) => s[n] ?? 0;
  const avg = (b: string) => (g(`${b}Left`) + g(`${b}Right`)) / 2;
  return {
    jawOpen: g("jawOpen"),
    browInnerUp: g("browInnerUp"),
    browOuterUp: avg("browOuterUp"),
    browDown: avg("browDown"),
    smileL: g("mouthSmileLeft"),
    smileR: g("mouthSmileRight"),
    eyeSquint: avg("eyeSquint"),
    mouthPress: avg("mouthPress"),
    mouthFrown: avg("mouthFrown"),
    mouthPucker: g("mouthPucker"),
    mouthStretch: avg("mouthStretch"),
    noseSneer: avg("noseSneer"),
    eyeBlink: avg("eyeBlink"),
  };
}

/* ------------------------------ thresholds ------------------------------ */

/** A [low, high] ramp: a blendshape at or below low counts 0, at or above high counts 1. */
type Ramp = readonly [low: number, high: number];

/**
 * Every tunable number lives here. Each rule combines ramps into a raw score from 0 to 1.
 * Blendshape scores from MediaPipe are 0..1 and are small for a relaxed face (mostly under 0.1).
 *
 * `and` is how strictly a rule needs ALL of its cues: 1 means the weakest cue decides (a strict AND),
 * lower values let the strongest cue count for the rest, so a clear frown with relaxed brows is
 * still a partial "judging" instead of exactly zero.
 */
export const THRESHOLDS = {
  /** jawOpen AND browInnerUp both high. */
  shocked: { jawOpen: [0.15, 0.5], browInnerUp: [0.25, 0.65], and: 0.6 },
  /** mouthSmileLeft AND mouthSmileRight both high. */
  happy: { smile: [0.2, 0.6], and: 1 },
  /** One smile side much stronger than the other, plus slight eyeSquint. */
  smug: { smileStrong: [0.15, 0.35], smileGap: [0.15, 0.4], eyeSquint: [0.05, 0.3] },
  /** browDown high with mouthPress or mouthFrown. */
  judging: { browDown: [0.15, 0.4], mouthPress: [0.15, 0.4], mouthFrown: [0.15, 0.4], and: 0.6 },
  /** browInnerUp or a one-sided browOuterUp, with mouthFrown or mouthPucker. */
  confused: { browInnerUp: [0.3, 0.7], browOuterGap: [0.15, 0.45], mouthFrown: [0.15, 0.45], mouthPucker: [0.2, 0.5], and: 0.6 },
  /** browDown AND noseSneer high, with mouthFrown. */
  angry: { browDown: [0.2, 0.5], noseSneer: [0.15, 0.4], mouthFrown: [0.15, 0.4], and: 0.6 },
  /** eyeBlink high on both eyes. */
  tired: { eyeBlink: [0.3, 0.7], and: 1 },
  /** mouthStretch with mouthFrown or eyeSquint, and NOT smiling (a big laugh stretches and squints too). */
  cringe: { mouthStretch: [0.2, 0.5], mouthFrown: [0.15, 0.4], eyeSquint: [0.25, 0.55], smile: [0.4, 0.8], and: 0.6 },
} as const satisfies Record<string, Record<string, Ramp | number>>;

type Rule = keyof typeof THRESHOLDS;

/** Every label a face can score for (the 8 rules plus neutral). */
export const FACE_LABELS: readonly ExpressionLabel[] = [
  "shocked",
  "smug",
  "happy",
  "judging",
  "confused",
  "tired",
  "angry",
  "cringe",
  "neutral",
];

export type FaceScores = Record<ExpressionLabel, number>;

/* ------------------------------ scoring ------------------------------ */

const ramp = (x: number, [low, high]: Ramp): number => Math.min(1, Math.max(0, (x - low) / (high - low)));

/** Soft AND: `and` * weakest cue + (1 - `and`) * strongest cue. */
function softAnd(parts: number[], and: number): number {
  return and * Math.min(...parts) + (1 - and) * Math.max(...parts);
}

type Shapes = Record<string, number>;

/** Raw score (0..1) of each rule. No winner is picked here. */
function scoreRules(s: Shapes): Record<Rule, number> {
  const g = (name: string) => s[name] ?? 0;
  const pair = (base: string) => [g(`${base}Left`), g(`${base}Right`)] as const;
  const avg = (base: string) => {
    const [l, r] = pair(base);
    return (l + r) / 2;
  };
  const T = THRESHOLDS;

  const [smileL, smileR] = pair("mouthSmile");
  const [outerL, outerR] = pair("browOuterUp");
  const [blinkL, blinkR] = pair("eyeBlink");

  return {
    shocked: softAnd([ramp(g("jawOpen"), T.shocked.jawOpen), ramp(g("browInnerUp"), T.shocked.browInnerUp)], T.shocked.and),
    happy: softAnd([ramp(smileL, T.happy.smile), ramp(smileR, T.happy.smile)], T.happy.and),
    smug:
      ramp(Math.max(smileL, smileR), T.smug.smileStrong) *
      ((ramp(Math.abs(smileL - smileR), T.smug.smileGap) + ramp(avg("eyeSquint"), T.smug.eyeSquint)) / 2),
    judging: softAnd(
      [
        ramp(avg("browDown"), T.judging.browDown),
        Math.max(ramp(avg("mouthPress"), T.judging.mouthPress), ramp(avg("mouthFrown"), T.judging.mouthFrown)),
      ],
      T.judging.and,
    ),
    confused: softAnd(
      [
        Math.max(ramp(g("browInnerUp"), T.confused.browInnerUp), ramp(Math.abs(outerL - outerR), T.confused.browOuterGap)),
        Math.max(ramp(avg("mouthFrown"), T.confused.mouthFrown), ramp(g("mouthPucker"), T.confused.mouthPucker)),
      ],
      T.confused.and,
    ),
    angry: softAnd(
      [
        ramp(avg("browDown"), T.angry.browDown),
        ramp(avg("noseSneer"), T.angry.noseSneer),
        ramp(avg("mouthFrown"), T.angry.mouthFrown),
      ],
      T.angry.and,
    ),
    tired: softAnd([ramp(blinkL, T.tired.eyeBlink), ramp(blinkR, T.tired.eyeBlink)], T.tired.and),
    cringe:
      softAnd(
        [
          ramp(avg("mouthStretch"), T.cringe.mouthStretch),
          Math.max(ramp(avg("mouthFrown"), T.cringe.mouthFrown), ramp(avg("eyeSquint"), T.cringe.eyeSquint)),
        ],
        T.cringe.and,
      ) *
      (1 - ramp(Math.max(smileL, smileR), T.cringe.smile)),
  };
}

/**
 * Pure: blendshapes in, a score for EVERY label out (each 0..1, summing to 1).
 *
 * The 8 rules give raw scores. "neutral" is not a default winner: its raw score is how LOW all the
 * others are (1 - the strongest rule), so a relaxed face scores high on neutral and an expressive
 * one scores low. Everything is then divided by the total so the scores sum to 1. The label is
 * simply the top score. Exported so it can be tested without a browser.
 */
export function classify(shapes: Shapes): { label: ExpressionLabel; confidence: number; scores: FaceScores } {
  const rules = scoreRules(shapes);
  const raw: FaceScores = { ...rules, neutral: 1 - Math.max(...Object.values(rules)) };

  const total = FACE_LABELS.reduce((sum, l) => sum + raw[l], 0);
  const scores = Object.fromEntries(FACE_LABELS.map((l) => [l, total > 0 ? raw[l] / total : l === "neutral" ? 1 : 0])) as FaceScores;

  // Top score; an exact tie goes to the alphabetically first label so the result is deterministic.
  const label = [...FACE_LABELS].sort((a, b) => scores[b] - scores[a] || a.localeCompare(b))[0];
  return { label, confidence: scores[label], scores };
}

/* ------------------------------ model ------------------------------ */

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
          outputFaceBlendshapes: true,
          runningMode: "IMAGE",
          numFaces: 1,
        });
      } catch (err) {
        landmarker = null;
        throw new ModelLoadError(err);
      }
    })();
  }
  return landmarker;
}

/** Start loading the model early (e.g. as soon as a photo is chosen). Errors surface later, in analyzeExpression. */
export function preloadFaceLandmarker(): void {
  // The scanner is about 40 MB (wasm + model). With Data Saver on, do not fetch it speculatively: it still
  // loads when the match actually runs, just later.
  const connection = typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection : undefined;
  if (connection?.saveData) return;
  getFaceLandmarker().catch(() => {});
}

/* ------------------------------ analysis ------------------------------ */

const MAX_SIDE = 1024;

/** Decodes the photo (honouring EXIF orientation) into a canvas of at most 1024px. */
async function photoToCanvas(photoUrl: string): Promise<HTMLCanvasElement> {
  const blob = await (await fetch(photoUrl)).blob();
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function analyzeExpression(photoUrl: string): Promise<ExpressionResult> {
  // Stage "loading model": throws ModelLoadError (the real cause is logged).
  const model = await withStage("loading model", () => getFaceLandmarker());

  // Stage "reading face": decode the photo, run the model, turn blendshapes into scores.
  return withStage("reading face", async () => {
    const canvas = await photoToCanvas(photoUrl);
    const result = model.detect(canvas);

    const categories = result.faceBlendshapes?.[0]?.categories;
    if (!result.faceLandmarks?.length || !categories?.length) throw new NoFaceError();

    const shapes: Shapes = {};
    for (const c of categories) shapes[c.categoryName] = c.score;

    const top5 = categories
      .filter((c) => c.categoryName !== "_neutral")
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((c) => ({ name: c.categoryName, score: c.score }));

    return { ...classify(shapes), top5, inputs: ruleInputs(shapes), blendshapes: toVector(shapes) };
  });
}
