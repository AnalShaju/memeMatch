import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import embeddings from "../../public/models/meme-embeddings.json";

loadEnvConfig(process.cwd()); // the same .env files the build used
/** The domain the card footer shows ("" when NEXT_PUBLIC_SITE_URL is not set). */
const SITE_HOST = process.env.NEXT_PUBLIC_SITE_URL?.trim() ? new URL(process.env.NEXT_PUBLIC_SITE_URL.trim()).host : "";

const FIXTURES = path.join(__dirname, "..", "fixtures");
const MEME_DATA = embeddings as unknown as { name: string }[];

/** Records every request so we can prove the photo never left the browser. */
function trackRequests(page: Page) {
  const requests: { method: string; url: string; body: string | null }[] = [];
  page.on("request", (r) => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
  return requests;
}

function expectPhotoNeverSent(requests: ReturnType<typeof trackRequests>) {
  const network = requests.filter((r) => /^https?:/.test(r.url)); // blob: and data: never touch the network
  // The app only ever makes GETs, and none of them has a body.
  expect(network.filter((r) => r.method !== "GET")).toEqual([]);
  expect(network.filter((r) => r.body !== null)).toEqual([]);
  // Everything stays on our own origin: no third party, no analytics.
  // (Model hosting "hub" is the default, so Hugging Face may serve the static model files; "self" serves them from this site.)
  expect([...new Set(network.map((r) => new URL(r.url).host))].filter((h) => !/^(localhost:3123|(.+\.)?huggingface\.co|(.+\.)?hf\.co)$/.test(h))).toEqual([]);
  // No photo (blob or data URL) smuggled into a URL.
  expect(network.filter((r) => /blob:|data:image|base64/i.test(r.url))).toEqual([]);
}

async function expectNothingStored(page: Page) {
  const stored = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
    search: location.search,
  }));
  expect(stored).toEqual({ local: 0, session: 0, cookie: "", search: "" });
}

const findButton = (page: Page) => page.getByRole("button", { name: "Find the meme" });

async function expectResult(page: Page) {
  const card = page.locator("#share-card");
  await expect(card).toBeVisible({ timeout: 40_000 });

  // The card is pictures only: no title, no why-line, no blurb, no score. The only text is the tiny footer.
  expect((await card.innerText()).trim()).toBe(SITE_HOST);
  await expect(card.locator("h1, h2, h3")).toHaveCount(0);
  await expect(card.locator("p")).toHaveCount(1);
  expect(await card.locator("p").evaluate((el) => getComputedStyle(el).fontSize)).toBe("12px");
  expect(await card.locator("p").evaluate((el) => Number(getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700);

  // Exactly one meme: the hero on the card, served through the same-origin image proxy. Nothing else.
  await expect(card.locator("img:not([alt='Your photo'])")).toHaveCount(1);
  expect(await card.locator("img:not([alt='Your photo'])").getAttribute("src")).toMatch(/^\/api\/meme-image\?url=https%3A%2F%2Fi\.imgflip\.com%2F/);
  await expect(page.getByText("Also matched")).toHaveCount(0);
  await expect(page.locator("section[aria-labelledby=also-title]")).toHaveCount(0);

  // The meme image is visible and has its name as alt text (screen readers still need to know what it is).
  const meme = card.locator("img:not([alt='Your photo'])");
  await expect(meme).toBeVisible();
  const alt = await meme.getAttribute("alt");
  expect(MEME_DATA.some((m) => m.name === alt), `alt "${alt}" is a meme name`).toBe(true);
  await expect(card.getByAltText("Your photo")).toBeVisible();

  // The page shows only the card and the buttons: no headline, no score line, nothing under the card.
  // (Without the ?debug=1 box, which is allowed to show the data.)
  const pageText = await page.getByRole("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("[data-testid=debug]").forEach((el) => el.remove());
    return copy.textContent ?? "";
  });
  expect(pageText).not.toMatch(/You are|% match|Just for fun|Why:|Vibe:|energy|Tag your friend|Also matched/);
  // Only the card: Next keeps the hidden home page in the DOM too, and its lazy-loaded stickers never load while hidden.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll("#share-card img")].every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0),
      ),
    )
    .toBe(true);

  const download = page.getByRole("button", { name: "Download card" });
  await expect(download).toBeVisible();
  await expect(download).toBeEnabled();
  await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
  const another = page.getByRole("link", { name: "Get another meme" });
  await expect(another).toBeVisible();
  expect(await another.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
  return { card };
}

test.describe("flow", () => {
  test("take a photo -> find the meme -> result, with the photo never leaving the browser", async ({ page }) => {
    const requests = trackRequests(page);
    // Remember every camera track so we can check the camera really is released.
    await page.addInitScript(() => {
      const w = window as unknown as { __tracks: MediaStreamTrack[]; __revoked: string[] };
      w.__tracks = [];
      w.__revoked = [];
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url: string) => {
        w.__revoked.push(url);
        revoke(url);
      };
      const md = navigator.mediaDevices;
      const original = md.getUserMedia.bind(md);
      md.getUserMedia = async (c) => {
        const stream = await original(c);
        w.__tracks.push(...stream.getTracks());
        return stream;
      };
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Take a photo", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForFunction(() => (document.querySelector("video")?.videoWidth ?? 0) > 0);
    await page.getByRole("button", { name: "Capture" }).click();
    await page.getByRole("button", { name: "Use this photo" }).click();
    await expect(page.getByAltText("Your chosen photo preview")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Camera light off.
    const live = await page.evaluate(() =>
      (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.filter((t) => t.readyState === "live").length,
    );
    expect(live).toBe(0);

    await findButton(page).click();
    await expect(page).toHaveURL(/\/result$/);
    const { card } = await expectResult(page);

    // Photo is on the card; Download works and gives a PNG.
    await expect(card.getByAltText("Your photo")).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download card" }).click()]);
    expect(download.suggestedFilename()).toBe("memematch-result.png");

    await expectNothingStored(page);
    expectPhotoNeverSent(requests);

    // "Get another meme" revokes the photo's object URL and starts over.
    const photoUrl = await page.evaluate(() => document.querySelector<HTMLImageElement>("img[alt='Your chosen photo preview']")!.src);
    expect(photoUrl).toMatch(/^blob:/);
    await page.getByRole("link", { name: "Get another meme" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => (window as unknown as { __revoked: string[] }).__revoked)).toContain(photoUrl);
    await expect(page.getByAltText("Your chosen photo preview")).toHaveCount(0);
  });

  test("upload: 3 photos each produce a result (winners printed)", async ({ page }) => {
    const requests = trackRequests(page);
    const rows: string[] = [];

    for (const name of ["smiling", "shocked", "neutral"]) {
      await page.goto("/?debug=1");
      await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, `${name}.jpg`));
      await findButton(page).click();
      await expectResult(page);
      const debug = await page.getByTestId("debug").innerText();
      // Every real result says how it was produced, and shows what CLIP saw and how the winner was picked.
      expect(debug).toMatch(/^source: clip/m);
      expect(debug).toMatch(/model load: \d+ ms\s+face find: \d+ ms\s+clip: \d+ ms\s+matching: [\d.]+ ms/);
      expect(debug.match(/^ {2}\d\. final /gm)).toHaveLength(5);
      expect(debug).toMatch(/not blank/);
      await expect(page.getByTestId("debug-crop")).toBeVisible();
      rows.push(`${name.padEnd(8)} -> ${debug.match(/^winner: (.+)$/m)![1]}`);

      // Get another meme: back to the start, photo cleared.
      await page.getByRole("link", { name: "Get another meme" }).click();
      await expect(page).toHaveURL(/\/(\?debug=1)?$/);
      await expect(page.getByAltText("Your chosen photo preview")).toHaveCount(0);
    }

    console.log("\nFIXTURE WINNERS\n" + rows.join("\n"));
    expectPhotoNeverSent(requests);
  });

  test("a photo with no face shows the friendly message and a way back", async ({ page }) => {
    const requests = trackRequests(page);
    await page.goto("/");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "landscape.jpg"));
    await findButton(page).click();

    const box = page.getByTestId("error");
    await expect(box).toContainText("No face found. Try a clearer, front-facing photo.", { timeout: 40_000 });
    await expect(page.getByTestId("error-stage")).toHaveText("Stage: reading face");
    await box.getByRole("link", { name: "Start over" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByAltText("Your chosen photo preview")).toHaveCount(0);
    expectPhotoNeverSent(requests);
  });

  test("opening /result with no photo goes back to the start", async ({ page }) => {
    await page.goto("/result");
    await expect(page).toHaveURL(/\/$/);
  });

  test("the face scanner failing to load shows its message", async ({ page }) => {
    await page.route("**/mediapipe/face_landmarker.task", (route) => route.abort());
    await page.goto("/");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await findButton(page).click();
    await expect(page.getByTestId("error")).toContainText("Couldn't load the face scanner. Refresh and try again.", { timeout: 40_000 });
    await expect(page.getByTestId("error-stage")).toHaveText("Stage: loading model");
  });

  test("the CLIP model failing to load shows the face scanner message", async ({ page }) => {
    await page.route(/vision_model.*\.onnx/, (route) => route.abort());
    await page.goto("/");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await findButton(page).click();
    await expect(page.getByTestId("error")).toContainText("Couldn't load the face scanner. Refresh and try again.", { timeout: 40_000 });
    await expect(page.getByTestId("error-stage")).toHaveText("Stage: loading model");
  });

  test("a hung analysis gives up after 20 seconds instead of loading forever", async ({ browser }) => {
    test.setTimeout(180_000);
    // A model download that is still making progress keeps the match alive (see ResultProvider), so first warm the
    // model cache: then a hung face scanner is the only thing left to wait for.
    const context = await browser.newContext();
    const warm = await context.newPage();
    await warm.goto("/");
    await warm.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await findButton(warm).click();
    await expect(warm.locator("#share-card")).toBeVisible({ timeout: 120_000 });
    await warm.close();

    const page = await context.newPage();
    await page.route("**/mediapipe/face_landmarker.task", () => new Promise(() => {})); // never answers
    await page.goto("/");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    const started = Date.now();
    await findButton(page).click();
    await expect(page.getByRole("status").filter({ hasText: "..." }).first()).toBeVisible(); // loading screen is up
    await expect(page.getByTestId("error")).toContainText("Something went wrong. Try another photo.", { timeout: 30_000 });
    await expect(page.getByTestId("error-stage")).toHaveText("Stage: loading model"); // the stage that was running when it timed out
    const seconds = (Date.now() - started) / 1000;
    expect(seconds).toBeGreaterThan(19);
    expect(seconds).toBeLessThan(26);
    await context.close();
  });

  test("the meme list failing shows its message", async ({ page }) => {
    await page.route("**/models/meme-embeddings.json", (route) => route.abort());
    await page.goto("/");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await findButton(page).click();
    await expect(page.getByTestId("error")).toContainText("Couldn't load memes. Try again.", { timeout: 40_000 });
    await expect(page.getByTestId("error-stage")).toHaveText("Stage: loading memes");
  });
});

test("/api/health reports every check ok", async ({ request }) => {
  const res = await request.get("/api/health");
  const body = await res.json();
  const failing = Object.entries(body.checks as Record<string, { ok: boolean; detail: string }>)
    .filter(([, c]) => !c.ok)
    .map(([name, c]) => `${name}: ${c.detail}`);
  expect(failing).toEqual([]);
  expect(res.status()).toBe(200);
  expect(body.ok).toBe(true);
});

/* ------------------------------ accuracy, stability and variety through the real app ------------------------------ */


/** Every portrait available: the three main fixtures plus tests/fixtures/faces. (The faces folder is partly git-ignored.) */
function portraitFixtures(): string[] {
  const main = ["smiling", "shocked", "neutral"].map((n) => path.join(FIXTURES, `${n}.jpg`));
  const extra = fs.existsSync(path.join(FIXTURES, "faces")) ? fs.readdirSync(path.join(FIXTURES, "faces")).filter((f) => /\.jpe?g$/i.test(f)).map((f) => path.join(FIXTURES, "faces", f)) : [];
  return [...main, ...extra].filter((f) => fs.existsSync(f));
}

/** Runs the real flow for one photo. Returns the winning meme's name and the debug text, or null if no face was found. */
async function matchFor(page: Page, photo: string): Promise<{ winner: string; debug: string } | null> {
  await page.goto("/?debug=1");
  await page.setInputFiles("input[type=file]:not([capture])", photo);
  await findButton(page).click();
  const outcome = await Promise.race([
    page.getByTestId("debug").waitFor({ timeout: 40_000 }).then(() => "ok"),
    page.getByTestId("error").waitFor({ timeout: 40_000 }).then(() => "error"),
  ]);
  if (outcome === "error") return null;

  // The meme on the card really has an image.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll("#share-card img")].every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0),
      ),
    )
    .toBe(true);

  const debug = await page.getByTestId("debug").innerText();
  return { winner: debug.match(/^winner: (.+)$/m)![1], debug };
}

test("matching is stable per photo and varied across faces", async ({ browser }) => {
  test.setTimeout(300_000);
  const photos = portraitFixtures();
  const results: { name: string; winner: string }[] = [];

  for (const photo of photos) {
    const context = await browser.newContext(); // a brand-new visitor each time
    const page = await context.newPage();
    const r = await matchFor(page, photo);
    await context.close();
    if (!r) continue; // art with no detectable face
    results.push({ name: path.basename(photo), winner: r.winner });
  }
  test.skip(results.length < 5, `needs at least 5 portraits with a face (found ${results.length}); see tests/fixtures/README.md`);

  console.log("\nWINNERS\n" + results.map((r) => `${r.name.padEnd(30)} ${r.winner}`).join("\n"));

  // Different faces give different winners.
  const winners = new Set(results.map((r) => r.winner));
  console.log(`different winners: ${winners.size} across ${results.length} faces`);
  expect(winners.size).toBeGreaterThanOrEqual(4);

  // The same photo twice (in two separate visits) gives the identical winner.
  for (const photo of [photos[0], photos[photos.length - 1]]) {
    const first = results.find((r) => r.name === path.basename(photo));
    if (!first) continue;
    const context = await browser.newContext();
    const again = await matchFor(await context.newPage(), photo);
    await context.close();
    expect(again?.winner, `${path.basename(photo)} run twice`).toEqual(first.winner);
  }
});

test("the page is the card and the actions only, 48px apart, centred", async ({ page }) => {
  await page.goto("/result?demo=1");
  const card = page.locator("#share-card");
  await expect(card).toBeVisible();
  await expect(card.locator("img:not([alt='Your photo'])")).toHaveCount(1);
  await expect(page.getByText("Also matched")).toHaveCount(0);

  // All the text in the page body: the footer on the card, the two buttons and the link. (Plus a heading for screen readers.)
  const lines = (await page.getByRole("main").innerText()).split("\n").map((l) => l.trim()).filter(Boolean);
  expect(lines.filter((l) => l !== "Your meme match")).toEqual([...(SITE_HOST ? [SITE_HOST] : []), "Download card", "Share", "Get another meme"]);
  await expect(page.getByRole("button", { name: "Download card" })).toHaveAttribute("aria-label", /Download card/);
  await expect(page.getByRole("button", { name: "Share" })).toHaveAttribute("aria-label", /Share/);

  // The result fades and slides in over 300ms: measure after that, or the boxes are mid-animation.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));

  const box = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!;
  const cardBox = await box(card);
  const downloadBox = await box(page.getByRole("button", { name: "Download card" }));
  const shareBox = await box(page.getByRole("button", { name: "Share" }));
  const linkBox = await box(page.getByRole("link", { name: "Get another meme" }));

  // 48px from the card to the actions; the buttons side by side; the link centred under them.
  expect(Math.round(downloadBox.y - (cardBox.y + cardBox.height))).toBe(48);
  expect(Math.abs(downloadBox.y - shareBox.y)).toBeLessThan(2);
  expect(linkBox.y).toBeGreaterThan(downloadBox.y + downloadBox.height);
  const mid = (b: { x: number; width: number }) => b.x + b.width / 2;
  expect(Math.abs(mid(linkBox) - mid(cardBox))).toBeLessThan(2);
  expect(Math.abs((downloadBox.x + shareBox.x + shareBox.width) / 2 - mid(cardBox))).toBeLessThan(2); // the pair is centred
});
