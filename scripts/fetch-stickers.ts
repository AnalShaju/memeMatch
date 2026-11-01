/**
 * Build stickers from Imgflip templates, with a review step.
 * Run: npm run stickers
 *
 * 1. Every template in STICKER_ALLOWLIST is downloaded once (scripts/.cache) and
 *    processed locally into TWO candidates: a background-removed "cutout" and a
 *    "framed" rounded-rectangle fallback. Nothing is hotlinked at runtime.
 * 2. scripts/.cache/contact-sheet.html shows every candidate next to its raw source.
 * 3. Only ids listed in APPROVED_STICKER_IDS (config/stickers.ts) are copied into
 *    public/stickers/ and public/stickers/manifest.json.
 *
 * Uniform processing for every sticker:
 *   - skip sources whose short side is under 300px
 *   - mask: threshold 128, open, close, fill small holes, keep the largest region, feather
 *   - crop to the subject and scale to the SAME height (400px = 200px @1x), or to the
 *     width cap (520px = 260px @1x) when it would be wider
 *   - black-and-white halftone with one fixed dot size, applied BEFORE any border
 *   - solid white outline (10px @1x), then a 3px #111 outline
 * A cutout that fails the quality checks is marked REJECTED and can never ship
 * (no half-cut subjects); use its "-framed" version instead.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { STICKER_ALLOWLIST, APPROVED_STICKER_IDS } from "../config/stickers";

/* ---------- types ---------- */

interface ImgflipMeme {
  id: string;
  name: string;
  url: string;
}

interface ImgflipResponse {
  success: boolean;
  data?: { memes: ImgflipMeme[] };
  error_message?: string;
}

interface ManifestEntry {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  kind: "cutout" | "framed";
  source: "Imgflip";
}

interface Candidate {
  id: string; // template id, or `${id}-framed`
  name: string;
  kind: "cutout" | "framed";
  file: string; // file name inside scripts/.cache/processed
  width: number;
  height: number;
  /** Set when the candidate must never ship. */
  rejected?: string;
}

interface TemplateResult {
  meme: ImgflipMeme;
  rawW: number;
  rawH: number;
  cutout?: Candidate;
  framed?: Candidate;
}

interface Skipped {
  name: string;
  id: string;
  reason: string;
}

/* ---------- constants (output is 2x; display size is half) ---------- */

const run = promisify(execFile);
const ROOT = process.cwd();
const CACHE = path.join(ROOT, "scripts", ".cache");
const PROCESSED = path.join(CACHE, "processed");
const RAW = path.join(CACHE, "raw");
const OUT = path.join(ROOT, "public", "stickers");

const MIN_SHORT_SIDE = 300; // px, smaller sources would upscale to blur
const H_FINAL = 400; // every sticker is this tall (200px @1x), outlines included
const W_MAX = 520; // ...unless wider than this (260px @1x), then scale by width
const WHITE_PX = 20; // 10px @1x
const INK_PX = 6; // 3px @1x
const PAD = WHITE_PX + INK_PX;
const CELL = 10; // halftone dot pitch, identical for every sticker
const WORK = 600; // working resolution for mask cleanup
const FEATHER = 1.2; // blur sigma for the 1px feather (@2x)
const INF = 1e9; // far above any real squared distance, safe in double precision

const PAPER: readonly [number, number, number] = [243, 237, 220];
const INK: readonly [number, number, number] = [17, 17, 17];

/* ---------- morphology on binary masks (0 / 1) ---------- */

/** Squared Euclidean distance from every pixel to the nearest nonzero pixel of `set`. */
function distanceSq(set: Uint8Array, w: number, h: number): Float64Array {
  const grid = new Float64Array(w * h);
  for (let i = 0; i < grid.length; i++) grid[i] = set[i] ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);

  function pass(len: number): void {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = 0;
      for (;;) {
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        if (s <= z[k] && k > 0) k--;
        else break;
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  }

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    pass(h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
  return grid;
}

function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const d = distanceSq(mask, w, h);
  const out = new Uint8Array(w * h);
  const rr = r * r;
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= rr ? 1 : 0;
  return out;
}

function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d = distanceSq(inv, w, h);
  const out = new Uint8Array(w * h);
  const rr = r * r;
  for (let i = 0; i < out.length; i++) out[i] = d[i] > rr ? 1 : 0;
  return out;
}

function area(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return n;
}

/** Label 4-connected regions of `value` pixels. Returns labels and per-label stats. */
function labelRegions(
  mask: Uint8Array,
  w: number,
  h: number,
  value: 0 | 1,
): { label: Int32Array; sizes: number[]; touchesBorder: boolean[] } {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const sizes: number[] = [0];
  const touchesBorder: boolean[] = [false];
  let next = 0;
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== value || label[start]) continue;
    next++;
    let size = 0;
    let border = false;
    let sp = 0;
    stack[sp++] = start;
    label[start] = next;
    while (sp > 0) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      if (x > 0 && mask[p - 1] === value && !label[p - 1]) { label[p - 1] = next; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] === value && !label[p + 1]) { label[p + 1] = next; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] === value && !label[p - w]) { label[p - w] = next; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] === value && !label[p + w]) { label[p + w] = next; stack[sp++] = p + w; }
    }
    sizes.push(size);
    touchesBorder.push(border);
  }
  return { label, sizes, touchesBorder };
}

/** Keep only the largest region of 1s. `ratio` = largest area / total area (1 means one piece). */
function largestRegion(mask: Uint8Array, w: number, h: number): { mask: Uint8Array; ratio: number } {
  const { label, sizes } = labelRegions(mask, w, h, 1);
  let best = 0;
  let total = 0;
  for (let i = 1; i < sizes.length; i++) {
    total += sizes[i];
    if (sizes[i] > sizes[best]) best = i;
  }
  const out = new Uint8Array(w * h);
  if (best === 0) return { mask: out, ratio: 0 };
  for (let i = 0; i < out.length; i++) out[i] = label[i] === best ? 1 : 0;
  return { mask: out, ratio: sizes[best] / total };
}

/** Fill enclosed holes (background regions that do not touch the border) up to `maxArea` pixels. */
function fillHoles(mask: Uint8Array, w: number, h: number, maxArea: number): Uint8Array {
  const { label, sizes, touchesBorder } = labelRegions(mask, w, h, 0);
  const out = Uint8Array.from(mask);
  for (let i = 0; i < out.length; i++) {
    const l = label[i];
    if (l && !touchesBorder[l] && sizes[l] <= maxArea) out[i] = 1;
  }
  return out;
}

function bbox(mask: Uint8Array, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Anti-aliased 0..255 alpha from a binary mask. `snap` re-thresholds so outlines stay solid and smooth. */
async function softMask(mask: Uint8Array, w: number, h: number, sigma: number, snap: boolean): Promise<Uint8Array> {
  const grey = Buffer.alloc(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = mask[i] ? 255 : 0;
  let img = sharp(grey, { raw: { width: w, height: h, channels: 1 } }).blur(sigma);
  if (snap) img = img.threshold(128).blur(0.9);
  const out = await img
    .extractChannel(0) // sharp may return 3 identical channels; we index 1
    .raw()
    .toBuffer();
  if (out.length !== w * h) throw new Error(`mask buffer size ${out.length} != ${w * h}`);
  return new Uint8Array(out);
}

/* ---------- halftone (image only, identical for every sticker) ---------- */

/** Grayscale newsprint halftone: dots on a 45 degree grid, size follows darkness. */
async function halftone(rgba: Buffer, mask: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const grey = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .flatten({ background: { r: 190, g: 190, b: 190 } })
    .greyscale()
    .blur(1.2)
    .extractChannel(0)
    .raw()
    .toBuffer();
  if (grey.length !== w * h) throw new Error(`grey buffer size ${grey.length} != ${w * h}`);

  // Stretch contrast using the 4th..96th percentile of pixels inside the subject.
  const hist = new Array<number>(256).fill(0);
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      hist[grey[i]]++;
      count++;
    }
  }
  const pick = (frac: number): number => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= count * frac) return v;
    }
    return 255;
  };
  const lo = pick(0.04);
  const hi = Math.max(lo + 1, pick(0.96));

  const cos = Math.SQRT1_2;
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let l = (grey[i] - lo) / (hi - lo);
      l = Math.min(1, Math.max(0, l));
      l = Math.pow(l, 0.8); // lift mids so faces stay readable
      const coverage = 1 - l;
      const radius = Math.min(0.74, Math.sqrt(coverage / Math.PI)) * CELL;
      const u = ((x + y) * cos) / CELL;
      const v = ((y - x) * cos) / CELL;
      const du = (u - Math.round(u)) * CELL;
      const dv = (v - Math.round(v)) * CELL;
      const dist = Math.sqrt(du * du + dv * dv);
      const ink = Math.min(1, Math.max(0, radius - dist + 0.5));
      for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(PAPER[c] * (1 - ink) + INK[c] * ink);
    }
  }
  return out;
}

/* ---------- compositing ---------- */

/** Pad, add the solid white and ink outlines around `mask`, and draw the halftoned image on top. */
async function finish(
  tone: Uint8Array,
  mask: Uint8Array,
  cw: number,
  ch: number,
): Promise<{ png: Buffer; width: number; height: number }> {
  const W = cw + PAD * 2;
  const H = ch + PAD * 2;
  const padMask = new Uint8Array(W * H);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) padMask[(y + PAD) * W + x + PAD] = mask[y * cw + x];

  const bodyAlpha = await softMask(padMask, W, H, FEATHER, false);
  const whiteAlpha = await softMask(dilate(padMask, W, H, WHITE_PX), W, H, 2.2, true);
  const inkAlpha = await softMask(dilate(padMask, W, H, PAD), W, H, 2.2, true);

  const outBuf = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    const over = (cr: number, cg: number, cb: number, ca: number): void => {
      if (ca <= 0) return;
      const sa = ca / 255;
      const da = a / 255;
      const oa = sa + da * (1 - sa);
      r = (cr * sa + r * da * (1 - sa)) / oa;
      g = (cg * sa + g * da * (1 - sa)) / oa;
      b = (cb * sa + b * da * (1 - sa)) / oa;
      a = oa * 255;
    };
    over(INK[0], INK[1], INK[2], inkAlpha[i]);
    over(255, 255, 255, whiteAlpha[i]);
    if (bodyAlpha[i] > 0) {
      const x = Math.min(cw - 1, Math.max(0, (i % W) - PAD));
      const y = Math.min(ch - 1, Math.max(0, Math.floor(i / W) - PAD));
      const j = y * cw + x;
      over(tone[j * 3], tone[j * 3 + 1], tone[j * 3 + 2], bodyAlpha[i]);
    }
    outBuf[i * 4] = Math.round(r);
    outBuf[i * 4 + 1] = Math.round(g);
    outBuf[i * 4 + 2] = Math.round(b);
    outBuf[i * 4 + 3] = Math.round(a);
  }
  const png = await sharp(outBuf, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  return { png, width: W, height: H };
}

/** Subject size so the finished sticker is H_FINAL tall, or W_MAX wide when that would be wider. */
function targetSize(cw: number, ch: number): { w: number; h: number } {
  const innerH = H_FINAL - PAD * 2;
  const innerWMax = W_MAX - PAD * 2;
  let h = innerH;
  let w = Math.round((cw * innerH) / ch);
  if (w > innerWMax) {
    w = innerWMax;
    h = Math.round((ch * innerWMax) / cw);
  }
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

/* ---------- cutout sticker ---------- */

interface CutoutResult {
  png: Buffer;
  width: number;
  height: number;
  rejected?: string;
  /** Centre of the largest region in source pixels, used by the framed fallback. */
  centre: { x: number; y: number } | null;
}

async function makeCutout(cut: Buffer): Promise<CutoutResult> {
  const meta = await sharp(cut).metadata();
  const sw = meta.width ?? 0;
  const sh = meta.height ?? 0;

  // Rough bounding box of the subject at source resolution.
  const full = await sharp(cut).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rough = new Uint8Array(sw * sh);
  for (let i = 0; i < rough.length; i++) rough[i] = full.data[i * 4 + 3] >= 128 ? 1 : 0;
  const rb = bbox(rough, sw, sh);
  if (!rb) throw new Error("background removal left nothing visible");

  // Working copy (<= 600px) used for mask cleanup and quality checks.
  const crop = sharp(cut).extract({ left: rb.x0, top: rb.y0, width: rb.x1 - rb.x0 + 1, height: rb.y1 - rb.y0 + 1 });
  const work = await crop
    .resize({ width: WORK, height: WORK, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ww = work.info.width;
  const wh = work.info.height;

  // Mask: threshold 128 -> open (specks) -> close (pin-holes) -> fill small holes -> largest region.
  let mask: Uint8Array = new Uint8Array(ww * wh);
  for (let i = 0; i < mask.length; i++) mask[i] = work.data[i * 4 + 3] >= 128 ? 1 : 0;
  mask = dilate(erode(mask, ww, wh, 2), ww, wh, 2);
  mask = erode(dilate(mask, ww, wh, 3), ww, wh, 3);
  const totalArea = Math.max(1, area(mask));
  mask = fillHoles(mask, ww, wh, Math.round(totalArea * 0.02));
  const biggest = largestRegion(mask, ww, wh);
  mask = biggest.mask;
  const mb = bbox(mask, ww, wh);
  if (!mb) throw new Error("mask empty after cleanup");

  // Quality checks: never ship a half-cut or shredded subject.
  const reasons: string[] = [];
  const cw0 = mb.x1 - mb.x0 + 1;
  const ch0 = mb.y1 - mb.y0 + 1;
  if (biggest.ratio < 0.85) reasons.push(`fragmented (largest piece is ${Math.round(biggest.ratio * 100)}% of the cutout)`);
  const fill = area(mask) / (cw0 * ch0);
  if (fill < 0.3) reasons.push(`sparse shape (fills ${Math.round(fill * 100)}% of its box)`);
  // Does the subject touch all four edges of the ORIGINAL image? (Touching one to three,
  // e.g. shoulders running off the bottom, is normal for memes.)
  const k = (rb.x1 - rb.x0 + 1) / ww;
  const edgeTol = 3;
  let sides = 0;
  if (rb.x0 + mb.x0 * k <= edgeTol) sides++;
  if (rb.y0 + mb.y0 * k <= edgeTol) sides++;
  if (rb.x0 + (mb.x1 + 1) * k >= sw - edgeTol) sides++;
  if (rb.y0 + (mb.y1 + 1) * k >= sh - edgeTol) sides++;
  if (sides >= 4) reasons.push("subject touches all four edges of the source (background probably not removed)");
  const aspect = cw0 / ch0;
  if (aspect < 0.45 || aspect > 2.5) reasons.push(`extreme proportions (${aspect.toFixed(2)}:1), looks like a strip or multi-panel image`);
  const roughArea = (rb.x1 - rb.x0 + 1) * (rb.y1 - rb.y0 + 1);
  if (roughArea / (sw * sh) < 0.06) reasons.push("subject is tiny in the source image");

  // Centre of the cleaned region, mapped back to source pixels (for the framed fallback).
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) if (mask[y * ww + x]) { sx += x; sy += y; n++; }
  const scale = (rb.x1 - rb.x0 + 1) / ww;
  const centre = n > 0 ? { x: rb.x0 + (sx / n) * scale, y: rb.y0 + (sy / n) * scale } : null;

  // Crop to the cleaned subject, use the cleaned mask as alpha, and scale to the exact target size.
  const crgba = Buffer.alloc(cw0 * ch0 * 4);
  for (let y = 0; y < ch0; y++) {
    for (let x = 0; x < cw0; x++) {
      const s = (y + mb.y0) * ww + (x + mb.x0);
      const d = y * cw0 + x;
      crgba[d * 4] = work.data[s * 4];
      crgba[d * 4 + 1] = work.data[s * 4 + 1];
      crgba[d * 4 + 2] = work.data[s * 4 + 2];
      crgba[d * 4 + 3] = mask[s] ? 255 : 0;
    }
  }
  const t = targetSize(cw0, ch0);
  const scaled = await sharp(crgba, { raw: { width: cw0, height: ch0, channels: 4 } })
    .resize({ width: t.w, height: t.h, fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  let fmask: Uint8Array = new Uint8Array(t.w * t.h);
  for (let i = 0; i < fmask.length; i++) fmask[i] = scaled[i * 4 + 3] >= 128 ? 1 : 0;
  fmask = largestRegion(fillHoles(fmask, t.w, t.h, Math.round(t.w * t.h * 0.01)), t.w, t.h).mask;

  const tone = await halftone(scaled, fmask, t.w, t.h);
  const done = await finish(tone, fmask, t.w, t.h);
  return { ...done, rejected: reasons.length ? reasons.join("; ") : undefined, centre };
}

/* ---------- framed fallback sticker ---------- */

/** Square crop around the subject's centre (or the image centre), rounded-rectangle sticker. */
async function makeFramed(
  source: Buffer,
  centre: { x: number; y: number } | null,
): Promise<{ png: Buffer; width: number; height: number }> {
  const meta = await sharp(source).metadata();
  const sw = meta.width ?? 0;
  const sh = meta.height ?? 0;
  const side = Math.round(0.72 * Math.min(sw, sh));
  const cx = centre ? centre.x : sw / 2;
  const cy = centre ? centre.y : sh / 2;
  const left = Math.min(sw - side, Math.max(0, Math.round(cx - side / 2)));
  const top = Math.min(sh - side, Math.max(0, Math.round(cy - side / 2)));
  const S = H_FINAL - PAD * 2;
  const rgba = await sharp(source)
    .extract({ left, top, width: side, height: side })
    .resize({ width: S, height: S, fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  // Rounded-rectangle mask.
  const r = Math.round(S * 0.12);
  const mask = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = Math.max(r - x, 0, x - (S - 1 - r));
      const dy = Math.max(r - y, 0, y - (S - 1 - r));
      mask[y * S + x] = dx * dx + dy * dy <= r * r ? 1 : 0;
    }
  }
  const tone = await halftone(rgba, mask, S, S);
  return finish(tone, mask, S, S);
}

/* ---------- fetching ---------- */

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function download(meme: ImgflipMeme): Promise<Buffer> {
  const file = path.join(CACHE, `${meme.id}.src`);
  if (await exists(file)) return fs.readFile(file);
  const res = await fetch(meme.url);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(file, buf);
  return buf;
}

async function cutout(meme: ImgflipMeme, source: Buffer): Promise<Buffer> {
  const file = path.join(CACHE, `${meme.id}.cutout.png`);
  if (await exists(file)) return fs.readFile(file);
  const input = path.join(CACHE, `${meme.id}.input.png`);
  await sharp(source).png().toFile(input); // normalise jpg/gif/etc.
  // Separate process: imgly ships its own libvips, which crashes next to ours.
  const tsxCli = path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
  const worker = path.join(ROOT, "scripts", "remove-bg-worker.ts");
  try {
    await run(process.execPath, [tsxCli, worker, input, file], { maxBuffer: 1024 * 1024 * 16 });
  } catch (err) {
    const raw = (err as { stderr?: string }).stderr ?? "";
    const stderr = raw.split(String.fromCharCode(10)).filter((l) => l.trim() && !l.includes("GLib")).slice(-2).join(" ");
    throw new Error(`background removal failed: ${stderr || String(err)}`);
  }
  return fs.readFile(file);
}

/* ---------- contact sheet ---------- */

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function candidateCell(c: Candidate, approved: ReadonlySet<string>): string {
  const status = c.rejected
    ? `<div class="bad">REJECTED, cannot ship<br><span>${esc(c.rejected)}</span></div>`
    : approved.has(c.id)
      ? `<div class="ok">APPROVED</div>`
      : `<div class="ok">ready</div>`;
  const tag = c.kind === "framed" ? `<b class="tag">framed</b>` : `<b class="tag cut">cutout</b>`;
  return `<figure class="cell${c.rejected ? " dim" : ""}">
      <div class="stage"><img class="sticker" src="processed/${esc(c.file)}" alt=""></div>
      <figcaption>${tag}<div class="name">${esc(c.name)}</div><code>${esc(c.id)}</code>${status}</figcaption>
    </figure>`;
}

async function writeContactSheet(results: TemplateResult[], skipped: Skipped[]): Promise<string> {
  const approved = new Set(APPROVED_STICKER_IDS);
  const rows = results
    .map((r) => {
      const cells = [
        `<figure class="cell"><div class="stage"><img class="raw" src="raw/${esc(r.meme.id)}.png" alt=""></div>
      <figcaption><b class="tag raw">source</b><div class="name">${esc(r.meme.name)}</div><code>${r.rawW}x${r.rawH}</code></figcaption></figure>`,
        r.cutout ? candidateCell(r.cutout, approved) : "",
        r.framed ? candidateCell(r.framed, approved) : "",
      ].join("\n");
      return `<section class="row">${cells}</section>`;
    })
    .join("\n");
  const skippedHtml = skipped.length
    ? `<h2>Skipped</h2><ul>${skipped.map((s) => `<li><b>${esc(s.name)}</b> ${s.id ? `<code>${esc(s.id)}</code>` : ""}: ${esc(s.reason)}</li>`).join("")}</ul>`
    : "";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Sticker contact sheet</title>
<style>
  body { margin: 0; padding: 28px; background: #FFF8ED; color: #111; font: 15px/1.35 system-ui, sans-serif; }
  h1 { font-size: 26px; margin: 0 0 6px; }
  p.help { margin: 0 0 22px; max-width: 820px; }
  .row { display: flex; flex-wrap: wrap; gap: 26px; align-items: flex-start; padding: 18px 0; border-top: 3px solid #111; }
  .cell { margin: 0; width: 250px; }
  .stage { height: 190px; display: flex; align-items: center; justify-content: center; }
  img.sticker { height: 180px; width: auto; max-width: 234px; } /* display size */
  img.raw { max-height: 180px; max-width: 234px; border: 2px solid #111; }
  figcaption { text-align: center; margin-top: 8px; }
  .name { font-weight: 700; }
  code { background: #fff; border: 2px solid #111; padding: 1px 6px; font-size: 13px; }
  .tag { display: inline-block; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; background: #C78BFF; border: 2px solid #111; padding: 1px 6px; margin-bottom: 4px; }
  .tag.cut { background: #FFE500; }
  .tag.raw { background: #fff; }
  .ok { font-weight: 700; margin-top: 4px; }
  .bad { margin-top: 4px; font-weight: 700; background: #FFE500; border: 2px solid #111; padding: 4px 6px; }
  .bad span { font-weight: 400; font-size: 12px; }
  .dim .sticker { opacity: .45; }
</style></head><body>
<h1>Sticker contact sheet</h1>
<p class="help">Every sticker is shown at its display size. Copy the ids you want into <code>APPROVED_STICKER_IDS</code> in
<code>config/stickers.ts</code>, then run <code>npm run stickers</code> again. Use the plain id for a cutout and
<code>id-framed</code> for the framed version. Rejected cutouts can never ship.</p>
${rows}
${skippedHtml}
</body></html>`;
  const file = path.join(CACHE, "contact-sheet.html");
  await fs.writeFile(file, html);
  return file;
}

/* ---------- main ---------- */

async function main(): Promise<void> {
  await fs.mkdir(PROCESSED, { recursive: true });
  await fs.mkdir(RAW, { recursive: true });
  await fs.mkdir(OUT, { recursive: true });

  let memes: ImgflipMeme[];
  try {
    const res = await fetch("https://api.imgflip.com/get_memes");
    const json = (await res.json()) as ImgflipResponse;
    if (!json.success || !json.data) throw new Error(json.error_message ?? "API returned failure");
    memes = json.data.memes;
  } catch (err) {
    console.warn(`[stickers] Could not fetch the Imgflip list: ${String(err)}. Leaving stickers unchanged.`);
    return;
  }

  const byName = new Map(memes.map((m) => [m.name.toLowerCase(), m]));
  const results: TemplateResult[] = [];
  const skipped: Skipped[] = [];

  for (const wanted of STICKER_ALLOWLIST) {
    const meme = byName.get(wanted.toLowerCase());
    if (!meme) {
      console.warn(`[stickers] WARNING: "${wanted}" not found in Imgflip's list, skipping.`);
      skipped.push({ name: wanted, id: "", reason: "not in Imgflip's free get_memes list" });
      continue;
    }
    try {
      const source = await download(meme);
      const meta = await sharp(source).metadata();
      const rawW = meta.width ?? 0;
      const rawH = meta.height ?? 0;
      if (Math.min(rawW, rawH) < MIN_SHORT_SIDE) {
        const reason = `source is ${rawW}x${rawH}, short side under ${MIN_SHORT_SIDE}px (would upscale to blur)`;
        console.warn(`[stickers] SKIP ${meme.name}: ${reason}`);
        skipped.push({ name: meme.name, id: meme.id, reason });
        continue;
      }
      await sharp(source).resize({ height: 360, withoutEnlargement: true }).png().toFile(path.join(RAW, `${meme.id}.png`));

      const result: TemplateResult = { meme, rawW, rawH };
      let centre: { x: number; y: number } | null = null;
      try {
        const cut = await cutout(meme, source);
        const made = await makeCutout(cut);
        centre = made.centre;
        const file = `${meme.id}.png`;
        await fs.writeFile(path.join(PROCESSED, file), made.png);
        result.cutout = { id: meme.id, name: meme.name, kind: "cutout", file, width: made.width, height: made.height, rejected: made.rejected };
      } catch (err) {
        console.warn(`[stickers] cutout failed for ${meme.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
      const framed = await makeFramed(source, centre);
      const fframed = `${meme.id}-framed.png`;
      await fs.writeFile(path.join(PROCESSED, fframed), framed.png);
      result.framed = { id: `${meme.id}-framed`, name: meme.name, kind: "framed", file: fframed, width: framed.width, height: framed.height };

      const note = result.cutout?.rejected ? ` cutout REJECTED (${result.cutout.rejected})` : result.cutout ? " cutout ok" : " no cutout";
      console.log(`[stickers] ${meme.name} (${meme.id}):${note}, framed ok`);
      results.push(result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`[stickers] SKIP ${meme.name}: ${reason}`);
      skipped.push({ name: meme.name, id: meme.id, reason });
    }
  }

  const sheet = await writeContactSheet(results, skipped);
  console.log(`[stickers] Contact sheet: ${sheet}`);

  // Only approved ids ship. Everything else in public/stickers is removed.
  const byId = new Map<string, Candidate>();
  for (const r of results) {
    if (r.cutout) byId.set(r.cutout.id, r.cutout);
    if (r.framed) byId.set(r.framed.id, r.framed);
  }
  for (const f of await fs.readdir(OUT)) if (f.endsWith(".png")) await fs.rm(path.join(OUT, f));

  const manifest: ManifestEntry[] = [];
  for (const id of APPROVED_STICKER_IDS) {
    const c = byId.get(id);
    if (!c) {
      console.warn(`[stickers] WARNING: approved id "${id}" was not processed, ignoring.`);
      continue;
    }
    if (c.rejected) {
      console.warn(`[stickers] WARNING: approved id "${id}" (${c.name}) is a REJECTED cutout and will not ship. Approve "${id}-framed" instead.`);
      continue;
    }
    const file = `${slugify(c.name)}${c.kind === "framed" ? "-framed" : ""}.png`;
    await fs.copyFile(path.join(PROCESSED, c.file), path.join(OUT, file));
    manifest.push({ id: c.id, name: c.name, src: `/stickers/${file}`, width: c.width, height: c.height, kind: c.kind, source: "Imgflip" });
  }
  await fs.writeFile(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  // next/image caches optimised copies by URL; drop them so changes show up.
  await fs.rm(path.join(ROOT, ".next", "cache", "images"), { recursive: true, force: true });
  console.log(`[stickers] Approved ${manifest.length} of ${APPROVED_STICKER_IDS.length} id(s); manifest written.`);
  if (APPROVED_STICKER_IDS.length === 0) {
    console.log("[stickers] APPROVED_STICKER_IDS is empty. Open the contact sheet, pick ids, and rerun.");
  }
}

main().catch((err: unknown) => {
  console.warn(`[stickers] Unexpected failure: ${String(err)}`);
});
