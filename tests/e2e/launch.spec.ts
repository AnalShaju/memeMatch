import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const FIXTURES = path.join(__dirname, "..", "fixtures");

/** Collects everything that would show up as a red line in the console. */
function watchConsole(page: Page) {
  const problems: string[] = [];
  // MediaPipe writes its harmless startup notice ("INFO: Created TensorFlow Lite XNNPACK delegate for CPU.") through console.error.
  page.on("console", (m) => m.type() === "error" && !/^INFO:/.test(m.text()) && problems.push(`console.error: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()}: ${r.url()}`));
  return problems;
}

for (const [name, viewport] of [["360px", { width: 360, height: 740 }], ["1280px", { width: 1280, height: 800 }]] as const) {
  test(`${name}: /, the camera modal and /result?debug=1 render without console errors`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const problems = watchConsole(page);

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Find the meme" })).toBeVisible();

    // The camera modal (the browser's fake camera feeds it).
    await page.getByRole("button", { name: "Take a photo", exact: true }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForFunction(() => (document.querySelector("video")?.videoWidth ?? 0) > 0);
    await page.getByRole("button", { name: "Cancel" }).first().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // /result?debug=1 with a real photo.
    await page.goto("/?debug=1");
    await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
    await page.getByRole("button", { name: "Find the meme" }).click();
    await expect(page.getByTestId("debug")).toBeVisible({ timeout: 180_000 });
    await expect(page.locator("#share-card")).toBeVisible();

    expect(problems).toEqual([]);
    await context.close();
  });
}

test("share metadata: title, description, Open Graph, Twitter card, icon and the preview image", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("MemeMatch");
  const meta = (sel: string) => page.locator(sel).first().getAttribute("content");
  expect((await meta('meta[name="description"]'))!.length).toBeGreaterThan(20);
  expect(await meta('meta[property="og:title"]')).toBe("MemeMatch");
  expect(await meta('meta[property="og:image"]')).toMatch(/\/og\.png$/);
  expect(await meta('meta[property="og:image:width"]')).toBe("1200");
  expect(await meta('meta[property="og:image:height"]')).toBe("630");
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
  expect(await meta('meta[name="twitter:image"]')).toMatch(/\/og\.png$/);
  await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute("href", /icon/);
  const og = await request.get("/og.png");
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toBe("image/png");
  // With NEXT_PUBLIC_SITE_URL set, the share image address is absolute and on that site.
  if (process.env.NEXT_PUBLIC_SITE_URL?.trim()) expect(await meta('meta[property="og:image"]')).toMatch(/^https?:\/\//);
});

test("404 page: same style, a button back to /", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res!.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No meme here" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the start" }).click();
  await expect(page).toHaveURL(/\/$/);
});
