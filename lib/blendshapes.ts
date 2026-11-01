/**
 * The expressive blendshapes used to compare faces: the user's face and each meme's face.
 * A face becomes a vector in THIS fixed order. It leaves out eyeLook* (where the eyes point, not an
 * expression), tongueOut, jaw sideways/forward, mouthClose and _neutral.
 *
 * Shared by the app and by scripts/build-labels.ts (which fingerprints the meme images).
 */
export const EXPRESSIVE_BLENDSHAPES = [
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "eyeSquintLeft",
  "eyeSquintRight",
  "eyeWideLeft",
  "eyeWideRight",
  "jawOpen",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "mouthPucker",
  "mouthPressLeft",
  "mouthPressRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthFunnel",
  "mouthRollLower",
  "mouthRollUpper",
  "mouthDimpleLeft",
  "mouthDimpleRight",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "mouthLowerDownLeft",
  "mouthLowerDownRight",
  "cheekSquintLeft",
  "cheekSquintRight",
  "cheekPuff",
  "noseSneerLeft",
  "noseSneerRight",
] as const;

export type BlendshapeName = (typeof EXPRESSIVE_BLENDSHAPES)[number];

/** A face as numbers (0..1), in EXPRESSIVE_BLENDSHAPES order. */
export type BlendshapeVector = number[];

/** Picks the expressive blendshapes out of a name -> score map. Missing names count as 0. */
export function toVector(scores: Record<string, number>): BlendshapeVector {
  return EXPRESSIVE_BLENDSHAPES.map((name) => scores[name] ?? 0);
}

/** Reads one blendshape out of a vector by name. */
export function valueOf(vector: BlendshapeVector, name: BlendshapeName): number {
  return vector[EXPRESSIVE_BLENDSHAPES.indexOf(name)] ?? 0;
}

/** Cosine similarity of two vectors, 0..1 for non-negative inputs. 0 if either is all zeros. */
export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}
