/**
 * Builds public/models/meme-embeddings.json: a CLIP fingerprint (512 numbers, length 1) of every Imgflip meme.
 * Run: npm run clip      (no app needs to be running)
 *
 *  1. Fetch https://api.imgflip.com/get_memes. Skip templates with more than 2 text boxes or a short side under 300px.
 *  2. Download each image into a temporary folder (deleted at the end; meme images are never committed).
 *  3. In headless Chromium (Playwright), with the same code and model (lib/clipConfig.ts) as the browser app: find the
 *     main face with MediaPipe, crop it (35% padding, square, model input size) and run the model. No single clear face (animals,
 *     cartoons, text): the centre square of the whole image is used and "faceFound" is false.
 *  4. Write [{ id, name, url, faceFound, embedding }] with the numbers rounded to 4 decimals.
 *
 * Run it again whenever the meme list changes, then commit public/models/ before pushing.
 * Only MEME images go through here. A user's photo never does.
 */
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { CLIP } from "../lib/clipConfig";
import type { PageResult } from "./clip-page";

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const OUT = path.join(PUBLIC, "models", "meme-embeddings.json");
const MIN_SIDE = 300;
const MAX_BOXES = 2;

interface ImgflipMeme {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  box_count: number;
}

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".task": "application/octet-stream",
  ".onnx": "application/octet-stream",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
};

/** A tiny static server: /public as it is, plus /__page.js (the bundle) and /__imgs/ (the downloaded memes). */
function serve(pageJs: string, imgDir: string): Promise<{ origin: string; close: () => void }> {
  const server = http.createServer(async (req, res) => {
    try {
      const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let file: string;
      if (url === "/") {
        res.setHeader("content-type", "text/html");
        res.end('<!doctype html><meta charset="utf-8"><script type="module" src="/__page.js"></script>');
        return;
      } else if (url === "/__page.js") {
        res.setHeader("content-type", "text/javascript");
        res.end(pageJs);
        return;
      } else if (url.startsWith("/__imgs/")) file = path.join(imgDir, path.basename(url));
      else file = path.join(PUBLIC, url);
      if (!path.resolve(file).startsWith(path.resolve(url.startsWith("/__imgs/") ? imgDir : PUBLIC))) throw new Error("outside");
      const data = await fs.readFile(file);
      res.setHeader("content-type", TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream");
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end("not found");
    }
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve({ origin: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => server.close() })),
  );
}

async function main(): Promise<void> {
  const res = await fetch("https://api.imgflip.com/get_memes");
  const json = (await res.json()) as { success: boolean; data?: { memes: ImgflipMeme[] }; error_message?: string };
  if (!json.success || !json.data) throw new Error(`Imgflip get_memes failed: ${json.error_message ?? res.status}`);

  const skipped: string[] = [];
  const memes = json.data.memes.filter((m) => {
    if (m.box_count > MAX_BOXES) return skipped.push(`${m.name}: ${m.box_count} text boxes (more than ${MAX_BOXES})`), false;
    if (Math.min(m.width, m.height) < MIN_SIDE) return skipped.push(`${m.name}: short side ${Math.min(m.width, m.height)}px (under ${MIN_SIDE})`), false;
    return true;
  });
  console.log(`model: ${CLIP.model}@${CLIP.revision.slice(0, 7)} (${CLIP.dtype}), input ${CLIP.size}px`);
  console.log(`Imgflip returned ${json.data.memes.length} templates, ${memes.length} pass the filters.`);

  const imgDir = await fs.mkdtemp(path.join(os.tmpdir(), "memematch-clip-"));
  const fileOf = (m: ImgflipMeme) => `${m.id}${path.extname(new URL(m.url).pathname) || ".jpg"}`;
  try {
    // Download (a few at a time).
    const queue = [...memes];
    const downloaded = new Set<string>();
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        for (let m = queue.shift(); m; m = queue.shift()) {
          try {
            const r = await fetch(m.url, { headers: { "user-agent": "MemeMatch/1.0 (build script)" } });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            await fs.writeFile(path.join(imgDir, fileOf(m)), Buffer.from(await r.arrayBuffer()));
            downloaded.add(m.id);
          } catch (err) {
            skipped.push(`${m.name}: download failed (${err instanceof Error ? err.message : err})`);
          }
        }
      }),
    );
    console.log(`Downloaded ${downloaded.size} images to a temporary folder.`);

    // The browser code, bundled.
    const bundle = await build({
      entryPoints: [path.join(__dirname, "clip-page.ts")],
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      target: "es2022",
      tsconfig: path.join(ROOT, "tsconfig.json"),
      define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_CLIP_HOSTING": JSON.stringify(process.env.NEXT_PUBLIC_CLIP_HOSTING ?? "") },
      logLevel: "error",
    });
    const server = await serve(bundle.outputFiles[0].text, imgDir);
    // A real Chrome, as the other scripts and the e2e tests use (headless).
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    const results: PageResult[] = [];
    try {
      const page = await (await browser.newContext()).newPage();
      page.on("pageerror", (e) => console.error("[page error]", e.message));
      await page.goto(server.origin);
      await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, undefined, { timeout: 30_000 });
      for (const [i, m] of memes.filter((x) => downloaded.has(x.id)).entries()) {
        const r = (await page.evaluate(([id, p]) => (window as unknown as { fingerprint: (a: string, b: string) => Promise<unknown> }).fingerprint(id, p), [m.id, `/__imgs/${fileOf(m)}`])) as PageResult;
        results.push(r);
        if (!r.ok) skipped.push(`${m.name}: ${r.note.split("\n")[0]}`);
        if ((i + 1) % 10 === 0 || i + 1 === downloaded.size) console.log(`  fingerprinted ${i + 1}/${downloaded.size}`);
      }
    } finally {
      await browser.close();
      server.close();
    }

    const round = (v: number) => Math.round(v * 1e4) / 1e4;
    const entries = memes.flatMap((m) => {
      const r = results.find((x) => x.id === m.id);
      if (!r?.ok || !r.embedding) return [];
      return [{ id: m.id, name: m.name, url: m.url, faceFound: r.faceFound, embedding: r.embedding.map(round) }];
    });
    await fs.mkdir(path.dirname(OUT), { recursive: true });
    await fs.writeFile(OUT, JSON.stringify(entries));
    // Which model made these numbers (a test checks it against lib/clipConfig.ts, so they can never drift apart).
    await fs.writeFile(OUT.replace(/\.json$/, ".model.json"), JSON.stringify({ model: CLIP.model, revision: CLIP.revision, dtype: CLIP.dtype, size: CLIP.size, dim: CLIP.dim }) + "\n");

    const size = (await fs.stat(OUT)).size;
    console.log(`\nmemes fingerprinted: ${entries.length}`);
    console.log(`with a face:         ${entries.filter((e) => e.faceFound).length} (the rest use the centre square of the image)`);
    console.log(`file:                ${path.relative(ROOT, OUT)}, ${(size / 1024).toFixed(0)} KB`);
    console.log(skipped.length ? `skipped (${skipped.length}):\n  ${skipped.join("\n  ")}` : "skipped: none");
  } finally {
    await fs.rm(imgDir, { recursive: true, force: true }); // never keep meme images
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
