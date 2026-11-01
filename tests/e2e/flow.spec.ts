import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const FIXTURES = path.join(__dirname, "..", "fixtures");
const TITLES = [
  "The Laughing Menace",
  "The Main Character",
  "The Confused Legend",
  "The Smug Menace",
  "The Professional Overthinker",
  "The Internet's Favourite Disaster",
];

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
  expect([...new Set(network.map((r) => new URL(r.url).host))]).toEqual(["localhost:3123"]);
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

  // Title
  const title = (await card.locator("h1").innerText()).trim();
  expect(TITLES).toContain(title);

  // 3 memes (hero + 2 in "Also matched"), all served through the same-origin image proxy and loaded.
  const memeSrcs = [
    await card.locator("img:not([alt='Your photo'])").getAttribute("src"),
    ...(await page.locator("section[aria-labelledby=also-title] img").evaluateAll((els) => els.map((e) => e.getAttribute("src")))),
  ];
  expect(memeSrcs).toHaveLength(3);
  for (const src of memeSrcs) expect(src).toMatch(/^\/api\/meme-image\?url=https%3A%2F%2Fi\.imgflip\.com%2F/);
  // Only the card and the "Also matched" row: Next keeps the hidden home page in the DOM too,
  // and its lazy-loaded stickers never load while hidden.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll("#share-card img, section[aria-labelledby=also-title] img")].every(
          (i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0,
        ),
      ),
    )
    .toBe(true);

  const download = page.getByRole("button", { name: "Download card" });
  await expect(download).toBeVisible();
  await expect(download).toBeEnabled();
  return { card, title };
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

  test("upload: 3 photos each produce a result (labels printed)", async ({ page }) => {
    const requests = trackRequests(page);
    const rows: string[] = [];
    const labels: Record<string, string> = {};

    for (const name of ["smiling", "shocked", "neutral"]) {
      await page.goto("/?debug=1");
      await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, `${name}.jpg`));
      await findButton(page).click();
      await expectResult(page);
      const debug = await page.getByTestId("debug").innerText();
      const label = debug.match(/label: (\w+)/)![1];
      const confidence = debug.match(/confidence: ([\d.]+)/)![1];
      labels[name] = label;
      rows.push(`${name.padEnd(8)} -> ${label.padEnd(9)} (confidence ${confidence})`);

      // Get another meme: back to the start, photo cleared.
      await page.getByRole("link", { name: "Get another meme" }).click();
      await expect(page).toHaveURL(/\/(\?debug=1)?$/);
      await expect(page.getByAltText("Your chosen photo preview")).toHaveCount(0);
    }

    console.log("\nFIXTURE LABELS\n" + rows.join("\n"));
    const distinct = new Set(Object.values(labels));
    if (distinct.size < 3) console.log(`NOTE: only ${distinct.size} distinct label(s) across the 3 fixtures: ${JSON.stringify(labels)}`);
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

  test("a hung analysis gives up after 20 seconds instead of loading forever", async ({ page }) => {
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
  });

  test("the meme list failing shows its message", async ({ page }) => {
    await page.route("**/api/memes", (route) => route.abort());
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
