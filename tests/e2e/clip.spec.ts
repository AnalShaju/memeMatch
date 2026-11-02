import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { CLIP } from "../../lib/clipConfig";

/**
 * CLIP matching through the real app, in Chrome. Prints the winner and top 5 for six different faces, and proves
 * the photo never leaves the browser by recording every request (page AND worker) made while matching.
 */
const FIXTURES = path.join(__dirname, "..", "fixtures");
/** Six different people / expressions / head angles (tests/fixtures/README.md says where they come from). */
const SIX = ["smiling.jpg", "shocked.jpg", "neutral.jpg", "faces/laughing.jpg", "faces/serious.jpg", "faces/frown.jpg"];

/** The app's own origin, and (default model hosting) Hugging Face, which serves only the static model files. */
const ALLOWED_HOSTS = /^(localhost:3123|(.+\.)?huggingface\.co|(.+\.)?hf\.co)$/;

interface Seen {
  method: string;
  url: string;
  body: string | null;
}

/** Every request in the context, including those made by the CLIP Web Worker. */
function record(context: BrowserContext): Seen[] {
  const seen: Seen[] = [];
  context.on("request", (r) => seen.push({ method: r.method(), url: r.url(), body: r.postData() }));
  return seen;
}

function expectPhotoNeverSent(seen: Seen[]) {
  const network = seen.filter((r) => /^https?:/.test(r.url)); // blob: and data: never touch the network
  expect(network.filter((r) => r.method !== "GET")).toEqual([]); // nothing is ever posted
  expect(network.filter((r) => r.body !== null)).toEqual([]); // and no request has a body
  const hosts = [...new Set(network.map((r) => new URL(r.url).host))];
  expect(hosts.filter((h) => !ALLOWED_HOSTS.test(h))).toEqual([]); // no third party except the model host
  expect(network.filter((r) => /blob:|data:image|base64/i.test(r.url))).toEqual([]); // no photo smuggled into a URL
}

async function match(page: Page, photo: string) {
  await page.goto("/?debug=1");
  await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, photo));
  const clicked = Date.now();
  await page.getByRole("button", { name: "Find the meme" }).click();
  const outcome = await Promise.race([
    page.getByTestId("debug").waitFor({ timeout: 180_000 }).then(() => "ok"),
    page.getByTestId("error").waitFor({ timeout: 180_000 }).then(() => "error"),
  ]);
  if (outcome === "error") return null;
  const debug = await page.getByTestId("debug").innerText();
  const top5 = [...debug.matchAll(/^ {2}(\d)\. final ([\d.]+)\s+similarity ([\d.]+)\s+funny \S+\s+(.+?)(?:\s+<- WINNER)?$/gm)].map((m) => ({
    rank: Number(m[1]),
    final: m[2],
    similarity: m[3],
    name: m[4],
  }));
  return { winner: debug.match(/^winner: (.+)$/m)![1], top5, debug, ms: Date.now() - clicked };
}

test("six different faces: winners, top 5, stability, and the photo never leaves the browser", async ({ browser }) => {
  test.setTimeout(600_000);
  const missing = SIX.filter((f) => !fs.existsSync(path.join(FIXTURES, f)));
  test.skip(missing.length > 0, `missing fixtures (see tests/fixtures/README.md): ${missing.join(", ")}`);

  const context = await browser.newContext();
  const seen = record(context);
  const page = await context.newPage();

  const winners: Record<string, string> = {};
  for (const photo of SIX) {
    const r = await match(page, photo);
    expect(r, `${photo} should have a face`).not.toBeNull();
    winners[photo] = r!.winner;
    console.log(`\n${photo}  ->  ${r!.winner}`);
    for (const t of r!.top5) console.log(`   ${t.rank}. ${t.name.padEnd(48)} similarity ${t.similarity}  final ${t.final}`);
    expect(r!.top5).toHaveLength(5);
    expect(r!.top5.find((t) => t.name === r!.winner)).toBeTruthy();
  }

  const distinct = new Set(Object.values(winners)).size;
  console.log(`\ndifferent winners: ${distinct} of ${SIX.length}`);
  expect(distinct).toBeGreaterThanOrEqual(5);

  // The same photo twice gives the same winner (same visit, then a brand-new visit).
  for (const photo of [SIX[0], SIX[3]]) {
    expect((await match(page, photo))!.winner, `${photo} again`).toBe(winners[photo]);
  }
  const fresh = await browser.newContext();
  expect((await match(await fresh.newPage(), SIX[1]))!.winner).toBe(winners[SIX[1]]);
  await fresh.close();

  // The network: the CLIP model, its runtime and the meme fingerprints were all fetched from this site, and no
  // request carried the photo.
  const urls = seen.map((r) => r.url);
  expect(urls.some((u) => u.includes(`${CLIP.model}/resolve/${CLIP.revision}/`) || u.includes(".onnx")) || urls.some((u) => u.includes(`/models/${CLIP.model}/onnx/`))).toBe(true);
  expect(urls.some((u) => u.includes("/models/ort/ort-wasm-simd-threaded.wasm"))).toBe(true);
  expect(urls.some((u) => u.includes("/models/meme-embeddings.json"))).toBe(true);
  expect(urls.filter((u) => /jsdelivr|unpkg|cdnjs|googleapis/i.test(u))).toEqual([]); // the onnx runtime is self-hosted
  expectPhotoNeverSent(seen);
  console.log(`requests made: ${seen.filter((r) => /^https?:/.test(r.url)).length}, all GET, no body, only this site and the model host`);
  await context.close();
});

test("a phone (Chrome emulation, 4x CPU slowdown): time to a result", async ({ browser }) => {
  test.setTimeout(600_000);
  test.skip(!fs.existsSync(path.join(FIXTURES, "smiling.jpg")), "needs tests/fixtures/smiling.jpg");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  // A first visit (nothing cached) and a second one (files cached), each from picking the photo to the card.
  for (const visit of ["first visit", "second visit"]) {
    await page.goto("/?debug=1");
    const picked = Date.now();
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await page.waitForTimeout(500); // the user looks at the photo for a moment before tapping
    await page.getByRole("button", { name: "Find the meme" }).click();
    await page.getByTestId("debug").waitFor({ timeout: 120_000 });
    const total = Date.now() - picked;
    const debug = await page.getByTestId("debug").innerText();
    const t = debug.match(/model load: (\d+) ms\s+face find: (\d+) ms\s+clip: (\d+) ms\s+matching: ([\d.]+) ms/)!;
    console.log(`${visit}: photo picked -> result ${(total / 1000).toFixed(1)} s   (model load ${t[1]} ms, face find ${t[2]} ms, clip ${t[3]} ms, matching ${t[4]} ms; includes the 1.5 s minimum loading screen and a 0.5 s pause)`);
  }
  await context.close();
});

test("first visit shows real download progress on the loading screen; a repeat visit shows none", async ({ browser }) => {
  test.setTimeout(300_000);
  test.skip(!fs.existsSync(path.join(FIXTURES, "smiling.jpg")), "needs tests/fixtures/smiling.jpg");
  const context = await browser.newContext();
  await context.addInitScript(() => {
    // Remember every loading message that is ever shown.
    const w = window as unknown as { __loading: string[] };
    w.__loading = [];
    new MutationObserver(() => {
      const t = document.querySelector("[role=status]")?.textContent ?? "";
      if (/meme brain/.test(t) && !w.__loading.includes(t)) w.__loading.push(t);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  // Start the model download a moment late, so the loading screen is certainly up while bytes arrive.
  await context.route(/huggingface\.co|\.hf\.co/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const page = await context.newPage();
  const seen = async () => page.evaluate(() => (window as unknown as { __loading: string[] }).__loading);

  await match(page, "smiling.jpg");
  const first = await seen();
  console.log(`first visit messages: ${first.slice(0, 3).join(" | ")} ... (${first.length} distinct)`);
  expect(first.length).toBeGreaterThan(0);
  expect(first[0]).toMatch(/^Loading the meme brain\.\.\. \d{1,2}%$/);
  expect(first.every((t) => Number(t.match(/(\d+)%/)![1]) <= 99)).toBe(true);

  // The same browser again: the weights come from the cache, so nothing is downloaded and no progress is shown.
  const hubRequests: string[] = [];
  context.on("request", (r) => /huggingface\.co|\.hf\.co/.test(r.url()) && hubRequests.push(r.url()));
  const again = await context.newPage();
  await again.addInitScript(() => ((window as unknown as { __loading: string[] }).__loading = []));
  await match(again, "smiling.jpg");
  expect(hubRequests.filter((u) => u.includes(".onnx") || /vision_model/.test(decodeURIComponent(u)))).toEqual([]); // nothing re-downloaded
  expect(await again.evaluate(() => (window as unknown as { __loading: string[] }).__loading)).toEqual([]);
  await context.close();
});
