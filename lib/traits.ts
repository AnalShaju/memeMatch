import { valueOf } from "@/lib/blendshapes";
import type { BlendshapeName, BlendshapeVector } from "@/lib/blendshapes";

/** A blendshape must be at least this strong to be mentioned. */
export const MIN_TRAIT = 0.25;
/** A difference between the two smile sides above this is a one-sided smirk. */
export const SMIRK_ASYMMETRY = 0.3;

interface Trait {
  phrase: string;
  /** How strong this trait is in the face (0..1): one blendshape, or the average of its left and right. */
  strength: (v: BlendshapeVector) => number;
}

const one = (name: BlendshapeName) => (v: BlendshapeVector) => valueOf(v, name);
const pair = (base: string) => (v: BlendshapeVector) =>
  (valueOf(v, `${base}Left` as BlendshapeName) + valueOf(v, `${base}Right` as BlendshapeName)) / 2;

/** Friendly phrases for the expressions a face can show. */
const TRAITS: Trait[] = [
  { phrase: "worried brows", strength: one("browInnerUp") },
  { phrase: "furrowed brows", strength: pair("browDown") },
  { phrase: "raised brows", strength: pair("browOuterUp") },
  { phrase: "wide eyes", strength: pair("eyeWide") },
  { phrase: "suspicious squint", strength: pair("eyeSquint") },
  { phrase: "sleepy eyes", strength: pair("eyeBlink") },
  { phrase: "dropped jaw", strength: one("jawOpen") },
  { phrase: "big smile", strength: pair("mouthSmile") }, // replaced by "one-sided smirk" when the smile is lopsided
  { phrase: "disappointed mouth", strength: pair("mouthFrown") },
  { phrase: "pressed lips", strength: pair("mouthPress") },
  { phrase: "puckered lips", strength: one("mouthPucker") },
  { phrase: "tense grimace", strength: pair("mouthStretch") },
  { phrase: "round little mouth", strength: one("mouthFunnel") },
  { phrase: "wrinkled nose", strength: pair("noseSneer") },
  { phrase: "puffed cheeks", strength: one("cheekPuff") },
  { phrase: "squeezed cheeks", strength: pair("cheekSquint") },
  { phrase: "dimpled grin", strength: pair("mouthDimple") },
];

/**
 * The user's top 2 expressions (each at least MIN_TRAIT strong) as friendly phrases, strongest first.
 * A smile that is much stronger on one side (by more than SMIRK_ASYMMETRY) is always "one-sided smirk".
 * Returns 0, 1 or 2 phrases.
 */
export function traitsFor(face: BlendshapeVector): string[] {
  const left = valueOf(face, "mouthSmileLeft");
  const right = valueOf(face, "mouthSmileRight");
  const smirk = Math.abs(left - right) > SMIRK_ASYMMETRY;

  const found = TRAITS.filter((t) => !(smirk && t.phrase === "big smile"))
    .map((t) => ({ phrase: t.phrase, strength: t.strength(face) }))
    .filter((t) => t.strength >= MIN_TRAIT)
    .sort((a, b) => b.strength - a.strength || a.phrase.localeCompare(b.phrase))
    .map((t) => t.phrase);

  return (smirk ? ["one-sided smirk", ...found] : found).slice(0, 2);
}

/** "Why: worried brows + dropped jaw = Futurama Fry energy" */
export function whyLine(traits: string[], memeName: string): string {
  const because = traits.length > 0 ? traits.join(" + ") : "a calm, unbothered face";
  return `Why: ${because} = ${memeName} energy`;
}
