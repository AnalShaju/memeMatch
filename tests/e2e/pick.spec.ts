import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import snapshot from "../../data/meme-labels.json";
import { toVector } from "../../lib/blendshapes";
import { classify } from "../../lib/expression";
import { bestMatch, faceHash, rankMemes, TIE_MARGIN } from "../../lib/pick";
import { traitsFor, whyLine } from "../../lib/traits";
import type { Meme } from "../../lib/memes";

/**
 * Matching on the real meme data, with synthetic faces: blendshape sets that look like each expression,
 * run through the app's own classifier. (The e2e flow tests use real photos.)
 */
const MEMES = snapshot as unknown as Meme[];
const ROOT = path.join(__dirname, "..", "..");

const FACES: Record<string, Record<string, number>> = {
  "big smile": { mouthSmileLeft: 0.8, mouthSmileRight: 0.82, eyeSquintLeft: 0.5, eyeSquintRight: 0.5, cheekSquintLeft: 0.5, cheekSquintRight: 0.5, mouthUpperUpLeft: 0.6, mouthUpperUpRight: 0.6 },
  "gentle smile": { mouthSmileLeft: 0.47, mouthSmileRight: 0.49, browOuterUpLeft: 0.3, browOuterUpRight: 0.3 },
  "one-sided smirk": { mouthSmileLeft: 0.7, mouthSmileRight: 0.1, eyeSquintLeft: 0.3, eyeSquintRight: 0.25 },
  surprised: { jawOpen: 0.6, browInnerUp: 0.8, browOuterUpLeft: 0.6, browOuterUpRight: 0.6, eyeWideLeft: 0.6, eyeWideRight: 0.6 },
  worried: { browInnerUp: 0.7, mouthFrownLeft: 0.4, mouthFrownRight: 0.4, mouthPucker: 0.3 },
  "angry glare": { browDownLeft: 0.7, browDownRight: 0.7, noseSneerLeft: 0.5, noseSneerRight: 0.5, mouthFrownLeft: 0.5, mouthFrownRight: 0.5, mouthPressLeft: 0.4, mouthPressRight: 0.4 },
  sleepy: { eyeBlinkLeft: 0.8, eyeBlinkRight: 0.8, jawOpen: 0.2 },
  relaxed: { mouthPressLeft: 0.05, mouthPressRight: 0.05, eyeSquintLeft: 0.1, eyeSquintRight: 0.1 },
};

const face = (shapes: Record<string, number>) => ({ vector: toVector(shapes), scores: classify(shapes).scores });

/** A made-up meme with no fingerprint, so its fit is exactly 0.9 * (the weight of the label the face scores 1 on). */
const plain = (id: string, weight = 1): Meme => ({ id, name: `Meme ${id}`, url: `https://i.imgflip.com/${id}.jpg`, label: "smug", labels: { smug: weight }, blendshapes: null });
const SMUG_FACE = { scores: { shocked: 0, smug: 1, happy: 0, judging: 0, confused: 0, tired: 0, angry: 0, cringe: 0, neutral: 0 }, vector: toVector({}) };

test("every meme has an image address, so a result can never be shown without one", () => {
  for (const m of MEMES) expect(m.url, m.name).toMatch(/^https:\/\/i\.imgflip\.com\//);
});

test("the meme data has fingerprints, blurbs and titles", () => {
  const fingerprinted = MEMES.filter((m) => m.blendshapes);
  expect(fingerprinted.length).toBeGreaterThanOrEqual(10);
  for (const m of fingerprinted) expect(m.blendshapes).toHaveLength(35);
  for (const m of MEMES) {
    expect(m.blurb, m.name).toBeTruthy();
    expect(m.blurb!.split(/\s+/).length, m.name).toBeLessThanOrEqual(8);
    expect(m.blurb, m.name).toMatch(/^[\x20-\x7e]+$/); // plain text, no emoji
  }
});

for (const [name, shapes] of Object.entries(FACES)) {
  test(`"${name}": one winner, identical every time, and it is the best fit`, () => {
    const { vector, scores } = face(shapes);
    const reference = bestMatch(scores, vector, MEMES)!;
    expect(reference.winner.meme.id).toBeTruthy();
    for (let i = 0; i < 25; i++) expect(bestMatch(scores, vector, MEMES)!.winner.meme.id).toBe(reference.winner.meme.id);

    // The winner is the top fit, or (only when several are within 2%) one of those near-ties.
    const ranked = rankMemes(scores, vector, MEMES);
    expect(reference.winner.fit).toBeGreaterThanOrEqual(ranked[0].fit * (1 - TIE_MARGIN));
    if (reference.tied.length === 1) expect(reference.winner.meme.id).toBe(ranked[0].meme.id);
    expect(reference.candidates).toContain(reference.winner); // the debug list always shows the winner
    expect(reference.candidates.length).toBeGreaterThanOrEqual(5);
  });
}

test("a near-tie is broken by the face, not by chance and not by the order of the list", () => {
  const memes = [plain("1"), plain("2"), plain("3"), plain("4")]; // all exactly tied
  const winners = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const vector = toVector({}).map((_, k) => ((i * 7 + k * 3) % 10) / 10); // 60 different faces
    const match = bestMatch(SMUG_FACE.scores, vector, memes)!;
    expect(match.tied).toHaveLength(4);
    winners.add(match.winner.meme.id);
    // Same face again, and with the list in another order: the same winner.
    expect(bestMatch(SMUG_FACE.scores, vector, memes)!.winner.meme.id).toBe(match.winner.meme.id);
    expect(bestMatch(SMUG_FACE.scores, vector, [...memes].reverse())!.winner.meme.id).toBe(match.winner.meme.id);
  }
  expect(winners.size).toBeGreaterThan(1); // different faces break the tie differently
});

test("memes more than 2% below the top fit are never picked, even in a tie", () => {
  const memes = [plain("1"), plain("2", 0.99), plain("3", 0.5)]; // fits 0.9, 0.891 (1% lower: tied), 0.45 (not tied)
  for (let i = 0; i < 40; i++) {
    const vector = toVector({}).map((_, k) => ((i * 3 + k) % 10) / 10);
    const match = bestMatch(SMUG_FACE.scores, vector, memes)!;
    expect(match.tied.map((r) => r.meme.id).sort()).toEqual(["1", "2"]);
    expect(match.winner.meme.id).not.toBe("3");
  }
});

test("different faces give different winners", () => {
  const winners = Object.entries(FACES).map(([name, shapes]) => {
    const { vector, scores } = face(shapes);
    return { name, winner: bestMatch(scores, vector, MEMES)!.winner.meme.name };
  });
  console.log(winners.map((f) => `${f.name.padEnd(16)} -> ${f.winner}`).join("\n"));
  expect(new Set(winners.map((f) => f.winner)).size).toBeGreaterThanOrEqual(5);
});

test("a smile never gets a stern or neutral-only meme as the winner", () => {
  for (const name of ["big smile", "gentle smile", "one-sided smirk"]) {
    const { vector, scores } = face(FACES[name]);
    const winner = bestMatch(scores, vector, MEMES)!.winner.meme;
    const friendly = (winner.labels.happy ?? 0) > 0 || winner.label === "smug" || (winner.labels.smug ?? 0) > 0;
    expect(friendly, `${name} got "${winner.name}" (${winner.label})`).toBe(true);
    expect(["neutral", "judging", "angry"]).not.toContain(winner.label);
  }
});

test("the face hash depends on the face, rounded to 0.1", () => {
  const { vector } = face(FACES["big smile"]);
  expect(faceHash(vector)).toBe(faceHash(vector.map((v) => v + 0.001))); // a tiny difference changes nothing
  expect(faceHash(vector)).not.toBe(faceHash(face(FACES["angry glare"]).vector));
});

test("traits: the strongest expressions become friendly phrases", () => {
  expect(traitsFor(face(FACES["one-sided smirk"]).vector)[0]).toBe("one-sided smirk");
  expect(traitsFor(face(FACES.surprised).vector)).toEqual(["worried brows", "dropped jaw"]);
  expect(traitsFor(face(FACES.sleepy).vector)).toContain("sleepy eyes");
  expect(traitsFor(face(FACES.relaxed).vector)).toEqual([]); // nothing above 0.25
  expect(whyLine(["worried brows", "dropped jaw"], "Futurama Fry")).toBe("Why: worried brows + dropped jaw = Futurama Fry energy");
  expect(whyLine([], "Yoda")).toBe("Why: a calm, unbothered face = Yoda energy");
});

test("no code is left over from the old top-3 result", () => {
  const leftovers = /AlsoMatched|TopMatches|also-title|Also matched|mulberry32|seedFor|pickMemes|RUNNER_UP|MEME_FAMILIES|familyKey|swapIn|fade-in|\bmatches\b\s*[:=\]]/;
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ts|tsx|css)$/.test(entry.name)) files.push(rel);
    }
  };
  for (const dir of ["app", "lib", "components", "config"]) walk(dir);
  files.push("scripts/build-labels.ts", "scripts/diagnose-matching.ts", "scripts/fingerprint-memes.ts");

  const found = files.flatMap((f) => fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").map((line, i) => ({ f, line, n: i + 1 })).filter((x) => leftovers.test(x.line)));
  expect(found.map((x) => `${x.f}:${x.n}: ${x.line.trim()}`)).toEqual([]);
  expect(fs.existsSync(path.join(ROOT, "components", "AlsoMatched.tsx"))).toBe(false);
  expect(MEMES.some((m) => "family" in m)).toBe(false);
});

test("the UI no longer renders a title, blurb, why-line or score (the data is kept for ?debug=1)", () => {
  const ui = ["app/result/page.tsx", "components/ShareCard.tsx"].map((f) => ({ f, text: fs.readFileSync(path.join(ROOT, f), "utf8") }));
  const rendering = /whyLine|titleFor|toPercent|\bblurb=|\bwhy=|\btitle=|Vibe|Just for fun|You are\b|Tag your friend/;
  for (const { f, text } of ui) {
    const hits = text.split("\n").map((line, i) => ({ line, n: i + 1 })).filter((x) => rendering.test(x.line));
    expect(hits.map((h) => `${f}:${h.n}: ${h.line.trim()}`)).toEqual([]);
  }
  // ...while the matching still produces them.
  const matching = fs.readFileSync(path.join(ROOT, "lib", "match.ts"), "utf8");
  expect(matching).toMatch(/title: meme\.title \?\? titleFor\(label\)/);
  expect(matching).toMatch(/why: whyLine\(traits, meme\.name\)/);
  expect(matching).toMatch(/blurb/);
});
