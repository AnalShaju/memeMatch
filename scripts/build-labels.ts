/**
 * Builds data/meme-labels.json, the labeled snapshot used by /api/memes.
 * Run: npm run labels            (writes the snapshot, prints counts per label)
 *      npm run labels -- --list  (also lists unlabeled candidates, to help add new ones)
 *      npm run labels -- --dry   (validate and print counts without writing)
 *
 * Only metadata is fetched (Imgflip get_memes). No images are downloaded or stored.
 * Labels come from config/meme-labels.ts: one primary label (weight 1.0) and up to 2 secondary labels
 * (weight 0.3 to 0.6) per template id.
 *
 * Output entry: { id, name, url, label, labels: { [label]: weight }, borrowed?: [label, ...] }
 */
import fs from "node:fs/promises";
import path from "node:path";
import { MEME_LABELS } from "../config/meme-labels";
import { NEIGHBORS } from "../lib/neighbors";
import type { ExpressionLabel } from "../lib/types";

const ALL_LABELS: ExpressionLabel[] = ["shocked", "smug", "happy", "judging", "confused", "tired", "angry", "cringe", "neutral"];
const MIN_PER_LABEL = Number(process.env.LABELS_MIN ?? 6); // counting secondaries; override only to test the borrowing
const MIN_SIDE = 300;
const MAX_BOXES = 2;
const MAX_SECONDARIES = 2;
const SECONDARY_RANGE = [0.3, 0.6] as const;
const BORROWED_WEIGHT = 0.3;

interface ImgflipMeme {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  box_count: number;
}

interface LabeledMeme {
  id: string;
  name: string;
  url: string;
  label: ExpressionLabel;
  labels: Partial<Record<ExpressionLabel, number>>;
  /** Labels added only to reach MIN_PER_LABEL, from a neighbor label. */
  borrowed?: ExpressionLabel[];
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

  const labeled: LabeledMeme[] = [];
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
    labeled.push({ id: m.id, name: m.name, url: m.url, label: primary, labels: { [primary]: 1, ...Object.fromEntries(secondaries) } });
  }
  const stale = Object.keys(MEME_LABELS).filter((id) => !usable.some((m) => m.id === id));
  if (stale.length) console.warn(`Warning: labeled ids no longer in the usable list (skipped): ${stale.join(", ")}`);
  if (problems.length) {
    console.error("\nLabel problems:\n  " + problems.join("\n  "));
    process.exit(1);
  }

  // Count per label including secondaries; borrow from neighbor labels' memes when a label is short.
  const countWith = (label: ExpressionLabel) => labeled.filter((m) => (m.labels[label] ?? 0) > 0).length;
  const secondaryCount = (m: LabeledMeme) => Object.keys(m.labels).length - 1;
  const failures: string[] = [];
  for (const label of ALL_LABELS) {
    for (const neighbor of NEIGHBORS[label]) {
      for (const donor of labeled.filter((m) => m.label === neighbor)) {
        if (countWith(label) >= MIN_PER_LABEL) break;
        if (donor.labels[label] || secondaryCount(donor) >= MAX_SECONDARIES) continue;
        donor.labels[label] = BORROWED_WEIGHT;
        donor.borrowed = [...(donor.borrowed ?? []), label];
      }
    }
    if (countWith(label) < MIN_PER_LABEL) failures.push(`${label} (${countWith(label)})`);
  }

  console.log(`\n${"label".padEnd(10)} ${"primary".padStart(7)} ${"+secondary".padStart(11)} ${"total".padStart(6)} ${"borrowed".padStart(9)}`);
  for (const label of ALL_LABELS) {
    const primary = labeled.filter((m) => m.label === label).length;
    const total = countWith(label);
    const borrowed = labeled.filter((m) => m.borrowed?.includes(label)).length;
    console.log(`${label.padEnd(10)} ${String(primary).padStart(7)} ${String(total - primary).padStart(11)} ${String(total).padStart(6)} ${String(borrowed).padStart(9)}`);
  }
  console.log(`labeled templates: ${labeled.length}, unlabeled (left out): ${unlabeled.length}`);

  if (process.argv.includes("--list")) {
    console.log("\nUnlabeled candidates:");
    for (const m of unlabeled) console.log(`  ${m.id}  ${m.name}`);
  }

  if (failures.length) {
    console.error(`\nFewer than ${MIN_PER_LABEL} memes (counting secondaries) even after borrowing: ${failures.join(", ")}`);
    process.exit(1);
  }

  if (process.argv.includes("--dry")) {
    console.log("\n--dry: nothing written.");
    return;
  }

  const out = path.join(__dirname, "..", "data", "meme-labels.json");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(labeled, null, 2) + "\n");
  console.log(`\nWrote ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
