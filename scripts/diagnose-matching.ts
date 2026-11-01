/**
 * Dev script: is the single best match accurate, stable for one photo, and different for different faces?
 * Run: npm run diagnose      (needs the app running: `npm run build && npx next start -p 3123`)
 * Env: BASE_URL (default http://localhost:3123), PHOTOS=substring to run fewer photos
 *
 *  A. the meme data: memes per label, how many have a face fingerprint, a blurb, a title
 *  B. for every photo in tests/fixtures (and tests/fixtures/faces): the real app is driven in Chrome
 *     (MediaPipe only runs in a browser) and its /result?debug=1 box is read. The matching is then run
 *     again here in Node on the same inputs, which shows, for each photo:
 *       the winner and the runner-ups with their fit (and its two parts), whether each used a fingerprint,
 *       whether a near-tie had to be broken, the "why" line, whether this script and the app agree, and
 *       whether running it twice gives the identical winner.
 *     Ends with a summary: how many different winners the photos produce.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { bestMatch } from "../lib/pick";
import type { FaceScores } from "../lib/pick";
import { traitsFor, whyLine } from "../lib/traits";
import type { Meme } from "../lib/memes";

const BASE = process.env.BASE_URL ?? "http://localhost:3123";
const ROOT = path.join(__dirname, "..");
const LABELS = ["shocked", "smug", "happy", "judging", "confused", "tired", "angry", "cringe", "neutral"] as const;

const pad = (v: string | number, n: number) => String(v).padEnd(n);
const rpad = (v: string | number, n: number) => String(v).padStart(n);

async function partA(): Promise<Meme[]> {
  const memes = (await (await fetch(`${BASE}/api/memes`)).json()) as Meme[];
  const fingerprinted = memes.filter((m) => m.blendshapes);
  console.log(`\n=== A. ${memes.length} memes from ${BASE}/api/memes ===`);
  console.log(`face fingerprint: ${fingerprinted.length}   label only: ${memes.length - fingerprinted.length}   blurb: ${memes.filter((m) => m.blurb).length}   own title: ${memes.filter((m) => m.title).length}`);
  console.log(`${pad("label", 10)} ${rpad("primary", 7)} ${rpad("+secondary", 11)} ${rpad("total", 6)} ${rpad("fingerprinted", 14)}`);
  for (const label of LABELS) {
    const primary = memes.filter((m) => m.label === label).length;
    const total = memes.filter((m) => (m.labels[label] ?? 0) > 0).length;
    const fp = memes.filter((m) => m.label === label && m.blendshapes).length;
    console.log(`${pad(label, 10)} ${rpad(primary, 7)} ${rpad(total - primary, 11)} ${rpad(total, 6)} ${rpad(fp, 14)}`);
  }
  console.log(`fingerprinted memes: ${fingerprinted.map((m) => m.name).join(", ")}`);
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

interface AppResult {
  scores: FaceScores;
  vector: number[];
  winner: string; // the meme the app showed
  title: string;
  why: string;
  blurb: string;
}

/** What the real app produced for a photo: read from its /result?debug=1 box and card. Null if no face. */
async function runApp(page: import("@playwright/test").Page, photo: string): Promise<AppResult | null> {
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
  const vector = lines
    .find((l) => l.startsWith("vector: "))!
    .slice(8)
    .split(",")
    .map(Number);
  const winnerLine = lines.find((l) => l.startsWith("winner: "))!.slice(8);
  // The card is pictures only now; the title, blurb and why-line are in the debug box.
  const field = (name: string) => (lines.find((l) => l.startsWith(`${name}: `)) ?? "").slice(name.length + 2);
  return {
    scores,
    vector,
    winner: winnerLine.slice(0, winnerLine.lastIndexOf(" (")), // "Name (87%, label, fingerprint)" -> "Name"
    title: field("title"),
    why: field("why"),
    blurb: field("blurb"),
  };
}

async function partB(memes: Meme[]): Promise<void> {
  const photos = fixturePhotos();
  console.log(`\n=== B. ${photos.length} photos ===`);
  const rows: { name: string; label: string; winner: string; tied: number }[] = [];
  let mismatches = 0;
  let unstable = 0;

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await (await browser.newContext()).newPage();
    for (const photo of photos) {
      const name = path.relative(path.join(ROOT, "tests", "fixtures"), photo).replace(/\\/g, "/");
      const app = await runApp(page, photo);
      if (!app) {
        console.log(`\n${name}: no face found`);
        continue;
      }
      const sorted = [...LABELS].sort((a, b) => app.scores[b] - app.scores[a]);
      console.log(`\n${name}`);
      console.log(`  face scores: ${sorted.slice(0, 4).map((l) => `${l} ${app.scores[l].toFixed(2)}`).join("  ")}`);

      // The same matching, run here. Twice, to check it is stable.
      const first = bestMatch(app.scores, app.vector, memes)!;
      const second = bestMatch(app.scores, app.vector, memes)!;
      const same = first.winner.meme.id === second.winner.meme.id;
      if (!same) unstable++;
      const agrees = first.winner.meme.name === app.winner;
      if (!agrees) mismatches++;

      for (const r of first.candidates) {
        const parts = r.usedFingerprint
          ? `0.6*cos ${r.similarity!.toFixed(2)} + 0.4*labels ${r.labelFit.toFixed(2)}`
          : `0.9*labels ${r.labelFit.toFixed(2)}`;
        const tag = r === first.winner ? "WINNER    " : "runner-up ";
        console.log(`  ${tag} ${r.fit.toFixed(3)}  ${pad(r.meme.name, 44)} [${pad(r.meme.label, 8)}] ${r.usedFingerprint ? "FINGERPRINT" : "labels only"}  (${parts})`);
      }
      if (first.tied.length > 1) console.log(`  near-tie: ${first.tied.length} memes within 2% of the top fit; broken by a stable hash of the face`);
      console.log(`  why:   ${whyLine(traitsFor(app.vector), first.winner.meme.name)}`);
      console.log(`  data (not shown on the card): title "${app.title}", blurb "${app.blurb}"`);
      console.log(`  same photo twice -> ${same ? "identical winner" : "DIFFERENT"}; this script ${agrees ? "agrees" : "DISAGREES"} with the app (${app.winner})`);
      rows.push({ name, label: sorted[0], winner: first.winner.meme.name, tied: first.tied.length });
    }
  } finally {
    await browser.close();
  }

  console.log(`\n=== SUMMARY (${rows.length} photos with a face) ===`);
  console.log(`${pad("photo", 34)} ${pad("top label", 10)} winner`);
  for (const r of rows) console.log(`${pad(r.name, 34)} ${pad(r.label, 10)} ${r.winner}${r.tied > 1 ? `  (tie of ${r.tied})` : ""}`);
  console.log(`\ndifferent winners: ${new Set(rows.map((r) => r.winner)).size} across ${rows.length} photos`);
  console.log(`unstable (same input, different winner): ${unstable}   script/app disagreements: ${mismatches}`);
}

async function main(): Promise<void> {
  const memes = await partA();
  await partB(memes);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
