/**
 * Builds data/meme-labels.json: the hand-written extras for each meme (title, blurb, old expression label).
 * The app uses it only for meme titles and the ?debug=1 box (and an optional "funny" rating, see lib/rank.ts).
 * It does NOT decide which meme you get: that is CLIP (npm run clip).
 *
 * Run: npm run labels            (writes the file)
 *      npm run labels -- --list  (also lists templates that have no entry)
 *      npm run labels -- --dry   (validate without writing)
 *
 * Only metadata is fetched (Imgflip get_memes). No images are downloaded or stored.
 * Labels come from config/meme-labels.ts and the witty copy from config/meme-copy.ts.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { MEME_COPY } from "../config/meme-copy";
import { MEME_LABELS } from "../config/meme-labels";
import type { ExpressionLabel } from "../lib/types";

const ALL_LABELS: ExpressionLabel[] = ["shocked", "smug", "happy", "judging", "confused", "tired", "angry", "cringe", "neutral"];
const MIN_SIDE = 300;
const MAX_BOXES = 2;
const MAX_SECONDARIES = 2;
const SECONDARY_RANGE = [0.3, 0.6] as const;

interface ImgflipMeme {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  box_count: number;
}

function validateSpec(id: string, spec: (typeof MEME_LABELS)[string]): string[] {
  const problems: string[] = [];
  const [primary, ...secondaries] = spec;
  if (!ALL_LABELS.includes(primary)) problems.push(`${id}: unknown primary "${primary}"`);
  if (secondaries.length > MAX_SECONDARIES) problems.push(`${id}: more than ${MAX_SECONDARIES} secondary labels`);
  const seen = new Set<string>([primary]);
  for (const [label, weight] of secondaries) {
    if (!ALL_LABELS.includes(label)) problems.push(`${id}: unknown secondary "${label}"`);
    if (seen.has(label)) problems.push(`${id}: label "${label}" listed twice (or same as the primary)`);
    seen.add(label);
    if (weight < SECONDARY_RANGE[0] || weight > SECONDARY_RANGE[1]) problems.push(`${id}: weight ${weight} for "${label}" is outside ${SECONDARY_RANGE[0]} to ${SECONDARY_RANGE[1]}`);
  }
  return problems;
}

async function main(): Promise<void> {
  const res = await fetch("https://api.imgflip.com/get_memes");
  const json = (await res.json()) as { success: boolean; data?: { memes: ImgflipMeme[] }; error_message?: string };
  if (!json.success || !json.data) throw new Error(`Imgflip get_memes failed: ${json.error_message ?? res.status}`);

  const usable = json.data.memes.filter((m) => m.box_count <= MAX_BOXES && m.width >= MIN_SIDE && m.height >= MIN_SIDE);
  console.log(`Imgflip returned ${json.data.memes.length} templates, ${usable.length} pass the size and box filters.`);

  const entries = [];
  const unlabeled: ImgflipMeme[] = [];
  const problems: string[] = [];
  for (const m of usable) {
    const spec = MEME_LABELS[m.id];
    if (!spec) {
      unlabeled.push(m);
      continue;
    }
    problems.push(...validateSpec(m.id, spec));
    const [primary, ...secondaries] = spec;
    const copy = MEME_COPY[m.id];
    if (!copy) {
      problems.push(`${m.id} (${m.name}): no entry in config/meme-copy.ts`);
      continue;
    }
    if (copy.blurb.trim().split(/\s+/).length > 8) problems.push(`${m.id}: blurb has more than 8 words: "${copy.blurb}"`);
    if (/[^\x20-\x7e]/.test(copy.blurb + (copy.title ?? ""))) problems.push(`${m.id}: blurb/title must be plain text (no emoji or special characters)`);
    entries.push({
      id: m.id,
      name: m.name,
      url: m.url,
      label: primary,
      labels: { [primary]: 1, ...Object.fromEntries(secondaries) },
      blurb: copy.blurb,
      ...(copy.title ? { title: copy.title } : {}),
    });
  }
  const stale = Object.keys(MEME_LABELS).filter((id) => !usable.some((m) => m.id === id));
  if (stale.length) console.warn(`Warning: labeled ids no longer in the usable list (skipped): ${stale.join(", ")}`);
  if (problems.length) {
    console.error("\nProblems:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  console.log(`entries: ${entries.length}, templates without an entry (they still get a CLIP fingerprint, just no title): ${unlabeled.length}`);

  if (process.argv.includes("--list")) {
    console.log("\nTemplates without an entry:");
    for (const m of unlabeled) console.log(`  ${m.id}  ${m.name}`);
  }
  if (process.argv.includes("--dry")) {
    console.log("\n--dry: nothing written.");
    return;
  }

  const out = path.join(__dirname, "..", "data", "meme-labels.json");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(entries, null, 2) + "\n");
  console.log(`\nWrote ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
