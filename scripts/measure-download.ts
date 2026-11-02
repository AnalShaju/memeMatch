/**
 * Dev script: what does a FIRST visit actually download? Cache disabled, a real match run, every response listed.
 * Run: npm run measure      (needs the app running: `npm run build && npx next start -p 3123`)
 * Env: BASE_URL (default http://localhost:3123), PHOTO (default tests/fixtures/smiling.jpg)
 *
 * Prints each request's transferred size (what the network carries, so compressed where the server compresses),
 * grouped by what it is, and the total. Also prints the second visit, which should download almost nothing.
 */
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3123";
const PHOTO = process.env.PHOTO ?? path.join(__dirname, "..", "tests", "fixtures", "smiling.jpg");

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);

function group(url: string): string {
  const u = new URL(url);
  if (u.origin !== new URL(BASE).origin) return `external: ${u.host}`;
  if (u.pathname.startsWith("/mediapipe")) return "MediaPipe";
  if (u.pathname.startsWith("/models/") || u.pathname.includes("onnx") || u.pathname.includes("clip")) return "CLIP model + runtime";
  if (u.pathname.startsWith("/_next/static/chunks") || u.pathname.startsWith("/_next/static/media")) return "app code";
  return "page, images, other";
}

async function visit(label: string, context: import("@playwright/test").BrowserContext, page: import("@playwright/test").Page) {
  const rows: { url: string; bytes: number }[] = [];
  const pending: Promise<void>[] = [];
  const onRequestFinished = (req: import("@playwright/test").Request) => {
    pending.push(
      req.sizes().then(
        (s) => void rows.push({ url: req.url(), bytes: s.responseBodySize + s.responseHeadersSize }),
        () => {},
      ),
    );
  };
  context.on("requestfinished", onRequestFinished);

  await page.goto(`${BASE}/`);
  await page.setInputFiles("input[type=file]:not([capture])", PHOTO);
  await page.getByRole("button", { name: "Find the meme" }).click();
  await page.locator("#share-card").waitFor({ timeout: 180_000 });
  await Promise.all(pending);
  context.off("requestfinished", onRequestFinished);

  const real = rows.filter((r) => /^https?:/.test(r.url));
  const total = real.reduce((n, r) => n + r.bytes, 0);
  console.log(`\n=== ${label}: ${real.length} requests, ${kb(total)} downloaded ===`);
  const groups = new Map<string, number>();
  for (const r of real) groups.set(group(r.url), (groups.get(group(r.url)) ?? 0) + r.bytes);
  for (const [g, n] of [...groups].sort((a, b) => b[1] - a[1])) console.log(`  ${g.padEnd(24)} ${kb(n).padStart(10)}`);
  console.log("  files over 100 KB:");
  for (const r of real.filter((x) => x.bytes > 100 * 1024).sort((a, b) => b.bytes - a.bytes)) {
    console.log(`    ${kb(r.bytes).padStart(10)}  ${new URL(r.url).pathname}`);
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    // First visit: a brand-new profile and the HTTP cache switched off, like the Network tab with "Disable cache".
    const context = await browser.newContext();
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await visit("FIRST visit (cache disabled)", context, page);
    await context.close();

    // Second visit in the same profile, cache on: run twice in one context, report the second.
    const warm = await browser.newContext();
    const p1 = await warm.newPage();
    await visit("warm-up visit (cache on)", warm, p1);
    await p1.close();
    const p2 = await warm.newPage();
    await visit("SECOND visit (cache on)", warm, p2);
    await warm.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
