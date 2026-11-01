/**
 * Builds data/meme-labels.json, the labeled snapshot used by /api/memes.
 * Run: npm run labels            (writes the snapshot, prints counts per label)
 *      npm run labels -- --list  (also lists unlabeled candidates, to help add new ones)
 *      npm run labels -- --dry   (validate and print counts without writing)
 *      npm run labels -- --no-fingerprints   (skip the MediaPipe step, keep the fingerprints already saved)
 *
 * The fingerprint step needs the app running: npm run build && npx next start -p 3123
 *
 * Only metadata is fetched (Imgflip get_memes). No images are downloaded or stored.
 * Labels come from config/meme-labels.ts: one primary label (weight 1.0) and up to 2 secondary labels
 * (weight 0.3 to 0.6) per template id.
 *
 * Output entry: { id, name, url, label, labels: { [label]: weight }, borrowed?: [label, ...] }
 */
import fs from "node:fs/promises";
import path from "node:path";
import { MEME_COPY } from "../config/meme-copy";
import { MEME_LABELS, NO_FINGERPRINT } from "../config/meme-labels";
import { fingerprintMemes } from "./fingerprint-memes";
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
  /** The face's 35 expressive blendshapes, or null when the image has no single clear face. */
  blendshapes?: number[] | null;
  blurb?: string;
  title?: string;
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

  // Witty copy (config/meme-copy.ts): blurb (8 words at most, plain text) and an optional title.
  const copyProblems: string[] = [];
  for (const m of labeled) {
    const copy = MEME_COPY[m.id];
    if (!copy) {
      copyProblems.push(`${m.id} (${m.name}): no entry in config/meme-copy.ts`);
      continue;
    }
    if (copy.blurb.trim().split(/\s+/).length > 8) copyProblems.push(`${m.id}: blurb has more than 8 words: "${copy.blurb}"`);
    if (/[^\x20-\x7e]/.test(copy.blurb + (copy.title ?? ""))) copyProblems.push(`${m.id}: blurb/title must be plain text (no emoji or special characters)`);
    m.blurb = copy.blurb;
    if (copy.title) m.title = copy.title;
  }
  if (copyProblems.length) {
    console.error("\nCopy problems:\n  " + copyProblems.join("\n  "));
    process.exit(1);
  }

  // Fingerprints: MediaPipe over every meme image (needs the app running; see scripts/fingerprint-memes.ts).
  const previous = new Map<string, LabeledMeme>();
  try {
    for (const m of JSON.parse(await fs.readFile(out, "utf8")) as LabeledMeme[]) previous.set(m.id, m);
  } catch {
    // first run: nothing to keep
  }
  const dropped: string[] = [];
  if (process.argv.includes("--no-fingerprints")) {
    for (const m of labeled) m.blendshapes = previous.get(m.id)?.blendshapes ?? null;
    console.log("\n--no-fingerprints: kept the fingerprints already in data/meme-labels.json");
  } else {
    const baseUrl = process.env.BASE_URL ?? "http://localhost:3123";
    console.log(`\nFingerprinting ${labeled.length} meme images with MediaPipe via ${baseUrl} ...`);
    const results = await fingerprintMemes(labeled, baseUrl);
    console.log(`${"meme".padEnd(50)} ${"faces".padStart(5)} ${"face width".padStart(10)}  result`);
    for (const m of [...labeled]) {
      const r = results.find((x) => x.id === m.id);
      if (!r || !r.imageOk) {
        dropped.push(`${m.id} ${m.name}: ${r?.note || "image did not load"}`);
        labeled.splice(labeled.indexOf(m), 1); // never ship a meme without a working image
        continue;
      }
      m.blendshapes = NO_FINGERPRINT[m.id] ? null : r.blendshapes;
      if (r.blendshapes && NO_FINGERPRINT[m.id]) r.note = `excluded on purpose: ${NO_FINGERPRINT[m.id]}`;
      console.log(`${m.name.slice(0, 50).padEnd(50)} ${String(r.faces).padStart(5)} ${(r.faceWidth ? Math.round(r.faceWidth * 100) + "%" : "-").padStart(10)}  ${m.blendshapes ? "FINGERPRINT" : "label only: " + (r.note || "excluded")}`);
    }
  }

  const withFingerprint = labeled.filter((m) => m.blendshapes).length;
  console.log(`\nfingerprints: ${withFingerprint} memes with a fingerprint, ${labeled.length - withFingerprint} label-only (of ${labeled.length})`);
  console.log(dropped.length ? `dropped (image did not load): ${dropped.join("; ")}` : "dropped: none (every image loaded)");

  // Stable field order in the JSON.
  const entries = labeled.map((m) => ({
    id: m.id,
    name: m.name,
    url: m.url,
    label: m.label,
    labels: m.labels,
    blendshapes: m.blendshapes ?? null,
    blurb: m.blurb,
    ...(m.title ? { title: m.title } : {}),
    ...(m.borrowed ? { borrowed: m.borrowed } : {}),
  }));
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(entries, null, 2) + "\n");
  console.log(`\nWrote ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
