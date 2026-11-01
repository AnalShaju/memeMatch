/**
 * Dev script: does matching spread across memes, and do different faces get different memes?
 * Run: npm run diagnose      (needs the app running: `npm run build && npx next start -p 3123`)
 * Env: BASE_URL (default http://localhost:3123), PARTS=a,b (default a,b), PHOTOS=substring to run fewer photos
 *
 *  a. memes per label (primary, with secondaries) as served by /api/memes
 *  b. for every photo in tests/fixtures (and tests/fixtures/faces): the face scores for all labels
 *     (read from the real app in Chrome, since MediaPipe only runs in a browser), the top 12 memes
 *     with their fit, then 50 picks and how many different memes they returned.
 *     Ends with a summary: do different photos get different top-12 lists?
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { pickMemes, rankMemes, resetPickHistory, TOP_N } from "../lib/pick";
import type { FaceScores } from "../lib/pick";
import type { Meme } from "../lib/memes";

const BASE = process.env.BASE_URL ?? "http://localhost:3123";
const ROOT = path.join(__dirname, "..");
const LABELS = ["shocked", "smug", "happy", "judging", "confused", "tired", "angry", "cringe", "neutral"] as const;
const PICKS = 50;

const pad = (v: string | number, n: number) => String(v).padEnd(n);
const rpad = (v: string | number, n: number) => String(v).padStart(n);

async function partA(): Promise<Meme[]> {
  const memes = (await (await fetch(`${BASE}/api/memes`)).json()) as Meme[];
  console.log(`\n=== A. memes per label (from ${BASE}/api/memes, ${memes.length} memes) ===`);
  console.log(`${pad("label", 10)} ${rpad("primary", 7)} ${rpad("+secondary", 11)} ${rpad("total", 6)}`);
  for (const label of LABELS) {
    const primary = memes.filter((m) => m.label === label).length;
    const total = memes.filter((m) => (m.labels[label] ?? 0) > 0).length;
    console.log(`${pad(label, 10)} ${rpad(primary, 7)} ${rpad(total - primary, 11)} ${rpad(total, 6)}`);
  }
  return memes;
}

function fixturePhotos(): string[] {
  const dirs = [path.join(ROOT, "tests", "fixtures"), path.join(ROOT, "tests", "fixtures", "faces")];
  const filter = process.env.PHOTOS;
  return dirs
    .flatMap((dir) =>
      fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter((f) => /\.(jpe?g|png)$/i.test(f))
            .map((f) => path.join(dir, f))
        : [],
    )
    .filter((p) => !filter || p.includes(filter));
}

interface PhotoResult {
  name: string;
  scores: FaceScores;
  top: string;
  top12: string[]; // meme ids, best first
  distinct: number;
  sameAsPrev: number;
  shareAny: number;
}

/** Face scores for a photo, read from the real app's /result?debug=1 box. Null when no face is found. */
async function faceScores(page: import("@playwright/test").Page, photo: string): Promise<FaceScores | null> {
  await page.goto(`${BASE}/?debug=1`, { waitUntil: "networkidle" });
  await page.setInputFiles("input[type=file]:not([capture])", photo);
  await page.getByRole("button", { name: "Find the meme" }).click();
  const outcome = await Promise.race([
    page.getByTestId("debug").waitFor({ timeout: 60_000 }).then(() => "ok"),
    page.getByTestId("error").waitFor({ timeout: 60_000 }).then(() => "error"),
  ]);
  if (outcome === "error") return null;
  const lines = (await page.getByTestId("debug").innerText()).split("\n");
  const scores = {} as FaceScores;
  for (const line of lines.slice(lines.findIndex((l) => l.startsWith("face scores")) + 1)) {
    const [label, value] = line.trim().split(/\s+/);
    if ((LABELS as readonly string[]).includes(label)) scores[label as (typeof LABELS)[number]] = Number(value);
  }
  return scores;
}

async function partB(memes: Meme[]): Promise<void> {
  const photos = fixturePhotos();
  console.log(`\n=== B. ${photos.length} photos: face scores, top ${TOP_N} memes by fit, ${PICKS} picks ===`);
  const byId = new Map(memes.map((m) => [m.id, m]));
  const results: PhotoResult[] = [];

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await (await browser.newContext()).newPage();
    for (const photo of photos) {
      const name = path.relative(path.join(ROOT, "tests", "fixtures"), photo).replace(/\\/g, "/");
      const scores = await faceScores(page, photo);
      if (!scores) {
        console.log(`\n${name}: no face found`);
        continue;
      }
      const sorted = [...LABELS].sort((a, b) => scores[b] - scores[a]);
      console.log(`\n${name}`);
      console.log(`  face scores: ${sorted.map((l) => `${l} ${scores[l].toFixed(2)}`).join("  ")}`);

      const ranked = rankMemes(scores, memes).slice(0, TOP_N);
      console.log(`  top ${TOP_N} by fit:`);
      ranked.forEach((r, i) => console.log(`    ${rpad(i + 1, 2)}. ${r.fit.toFixed(3)}  ${pad(r.meme.name, 46)} [${r.meme.label}]`));

      resetPickHistory();
      const seen = new Set<string>();
      let sameAsPrev = 0;
      let shareAny = 0;
      let prev: string[] = [];
      for (let i = 0; i < PICKS; i++) {
        const ids = pickMemes(scores, memes).map((r) => r.meme.id);
        ids.forEach((id) => seen.add(id));
        if (i > 0 && [...ids].sort().join() === [...prev].sort().join()) sameAsPrev++;
        if (i > 0 && ids.some((id) => prev.includes(id))) shareAny++;
        prev = ids;
      }
      console.log(`  ${PICKS} picks -> ${seen.size} distinct memes; identical to previous: ${sameAsPrev}/${PICKS - 1}; shared one with previous: ${shareAny}/${PICKS - 1}`);
      results.push({ name, scores, top: sorted[0], top12: ranked.map((r) => r.meme.id), distinct: seen.size, sameAsPrev, shareAny });
    }
  } finally {
    await browser.close();
  }

  // ---- summary ----
  console.log(`\n=== SUMMARY (${results.length} photos with a face) ===`);
  console.log(`${pad("photo", 34)} ${pad("top label", 10)} ${rpad("distinct/50", 11)}  most similar other photo (top-${TOP_N} overlap)`);
  for (const r of results) {
    let best = { name: "-", overlap: -1 };
    for (const o of results) {
      if (o === r) continue;
      const overlap = r.top12.filter((id) => o.top12.includes(id)).length;
      if (overlap > best.overlap) best = { name: o.name, overlap };
    }
    console.log(`${pad(r.name, 34)} ${pad(r.top, 10)} ${rpad(r.distinct, 11)}  ${best.name} (${best.overlap}/${TOP_N})`);
  }
  const lists = new Set(results.map((r) => r.top12.join(",")));
  const labelsSeen = new Set(results.map((r) => r.top));
  console.log(`\ndistinct top-${TOP_N} lists: ${lists.size} of ${results.length} photos`);
  console.log(`distinct top face labels: ${labelsSeen.size}  ${JSON.stringify(Object.fromEntries([...labelsSeen].map((l) => [l, results.filter((r) => r.top === l).length])))}`);
  console.log(`min distinct memes in ${PICKS} picks: ${Math.min(...results.map((r) => r.distinct))}`);
  void byId;
}

async function main(): Promise<void> {
  const only = process.env.PARTS?.toLowerCase().split(",") ?? ["a", "b"];
  const memes = await partA();
  if (only.includes("b")) await partB(memes);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
